import enMessages from "@messages/en.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RolesPageView } from "@/components/roles/roles-page-view";

let mockPermissions = ["identity.role.read"];
let mockRoles = ["principal"];

vi.mock("@/components/app/app-session-gate", () => ({
  useAppWorkspace: () => ({
    effectivePermissions: mockPermissions,
    actorRoles: mockRoles,
    enabledFeatures: [],
    schoolSlug: "heritage-academy",
    isTwoFactorRequired: false,
    refetchWorkspace: vi.fn(),
  }),
}));

vi.mock("@/lib/auth/auth-context", () => ({
  useAuth: () => ({
    user: { id: "actor-1", email: "principal@school.edu", roles: ["principal"] },
  }),
}));

function renderRolesPage(searchParams = "") {
  const onUrlUpdate = vi.fn();
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const utils = render(
    <NuqsTestingAdapter hasMemory searchParams={searchParams} onUrlUpdate={onUrlUpdate}>
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Kolkata">
          <RolesPageView />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </NuqsTestingAdapter>,
  );
  return { ...utils, onUrlUpdate };
}

describe("RolesPageView integration with nuqs and Orval client", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    mockPermissions = ["identity.role.read"];
    mockRoles = ["principal"];
    vi.restoreAllMocks();
  });

  it("blocks access without identity.role.read and performs zero role or user API requests", () => {
    mockPermissions = [];
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    renderRolesPage();
    expect(screen.getByText("Access denied")).toBeDefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not request /identity/users when lacking identity.user.read and renders permission-missing message", async () => {
    mockPermissions = ["identity.role.read"];
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/identity/roles") && !url.includes("/roles/")) {
        return new Response(
          JSON.stringify([
            {
              id: "11111111-1111-4111-8111-111111111101",
              name: "Fee Role",
              slug: "fee-role",
              description: null,
              isSystem: false,
              permissionsCount: 1,
              usersCount: 1,
              requires2Fa: false,
              createdAt: "2026-12-01T00:00:00.000Z",
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/identity/permissions")) {
        return new Response(
          JSON.stringify([{ code: "identity.role.read", module: "identity", description: "Read" }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          id: "11111111-1111-4111-8111-111111111101",
          name: "Fee Role",
          slug: "fee-role",
          description: null,
          isSystem: false,
          permissions: ["identity.role.read"],
          requires2Fa: false,
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    global.fetch = fetchMock;

    renderRolesPage("?tab=users");
    await waitFor(() => {
      expect(screen.getByText("User directory unavailable")).toBeDefined();
    });
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/identity/users"))).toBe(false);
  });

  it("shows generic Role not found state when ?role= returns 404", async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/identity/roles/99999999-9999-4999-8999-999999999999")) {
        return new Response(
          JSON.stringify({
            type: "/errors/NOT_FOUND",
            title: "Not Found",
            status: 404,
            detail: "Role not found",
            code: "NOT_FOUND",
            timestamp: "2026-12-18T00:00:00.000Z",
          }),
          { status: 404, headers: { "Content-Type": "application/problem+json" } },
        );
      }
      if (url.includes("/identity/roles")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderRolesPage("?role=99999999-9999-4999-8999-999999999999");
    await waitFor(() => {
      expect(screen.getByText("Role not found")).toBeDefined();
    });
  });

  it("keeps directory userSearch in component state and never syncs names/emails into URL query", async () => {
    mockPermissions = ["identity.role.read", "identity.user.read"];
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/identity/users")) {
        return new Response(JSON.stringify({ items: [], total: 0, page: 1, limit: 20 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { onUrlUpdate } = renderRolesPage("?tab=users");
    const searchInput = await screen.findByLabelText("Search users in current session");
    fireEvent.change(searchInput, { target: { value: "asha@school.edu" } });

    await waitFor(() => {
      expect(
        global.fetch &&
          (global.fetch as ReturnType<typeof vi.fn>).mock.calls.some(([u]) =>
            String(u).includes("search=asha%40school.edu"),
          ),
      ).toBe(true);
    });
    expect(onUrlUpdate).not.toHaveBeenCalled();
  });

  it("syncs q, module, role, tab, and page with nuqs URL state and reloads role after 409 CONFLICT", async () => {
    mockPermissions = ["identity.role.read", "identity.role.update", "identity.user.read"];
    let roleGetCount = 0;
    let roleName = "Fee Coordinator";
    global.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url.includes("/identity/roles/role-1") && method === "PUT") {
        return new Response(
          JSON.stringify({
            type: "/errors/CONFLICT",
            title: "Conflict",
            status: 409,
            detail: "Stale role",
            code: "CONFLICT",
            timestamp: "2026-12-18T00:00:00.000Z",
          }),
          { status: 409, headers: { "Content-Type": "application/problem+json" } },
        );
      }
      if (url.match(/\/identity\/roles\/role-[12]/) && method === "GET") {
        roleGetCount += 1;
        if (roleGetCount > 1) {
          roleName = "Fee Coordinator Reloaded";
        }
        const id = url.includes("role-2") ? "role-2" : "role-1";
        return new Response(
          JSON.stringify({
            id,
            name: id === "role-2" ? "Librarian" : roleName,
            slug: id === "role-2" ? "librarian" : "fee-coordinator",
            description: null,
            isSystem: false,
            permissions: ["identity.role.read"],
            requires2Fa: false,
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-17T08:00:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/identity/roles")) {
        return new Response(
          JSON.stringify([
            {
              id: "role-1",
              name: "Fee Coordinator",
              slug: "fee-coordinator",
              description: null,
              isSystem: false,
              permissionsCount: 1,
              usersCount: 1,
              requires2Fa: false,
              createdAt: "2026-12-01T00:00:00.000Z",
              updatedAt: "2026-12-17T08:00:00.000Z",
            },
            {
              id: "role-2",
              name: "Librarian",
              slug: "librarian",
              description: null,
              isSystem: false,
              permissionsCount: 1,
              usersCount: 0,
              requires2Fa: false,
              createdAt: "2026-12-01T00:00:00.000Z",
              updatedAt: "2026-12-17T08:00:00.000Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/identity/permissions")) {
        return new Response(
          JSON.stringify([
            { code: "identity.role.read", module: "identity", description: "Read roles" },
            { code: "finance.invoice.read", module: "finance", description: "Read invoices" },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/identity/users")) {
        return new Response(JSON.stringify({ items: [], total: 40, page: 1, limit: 20 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("{}", { status: 200 });
    });

    const { onUrlUpdate } = renderRolesPage("?role=role-1&tab=roles");
    await screen.findByDisplayValue("Fee Coordinator");

    fireEvent.change(screen.getByLabelText("Role name"), { target: { value: "Fee Local Edit" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("Role updated by another administrator");

    fireEvent.click(screen.getByRole("button", { name: "Reload latest role" }));
    await screen.findByDisplayValue("Fee Coordinator Reloaded");

    fireEvent.change(screen.getByLabelText("Search roles or permissions"), {
      target: { value: "lib" },
    });
    fireEvent.click(screen.getByLabelText("Module"));
    fireEvent.click(screen.getByRole("option", { name: "finance" }));
    fireEvent.click(screen.getByRole("button", { name: /Librarian/i }));
    const usersTab = screen.getByRole("tab", { name: "Directory & Assignments" });
    fireEvent.pointerDown(usersTab, { button: 0, ctrlKey: false });
    fireEvent.mouseDown(usersTab, { button: 0 });
    fireEvent.click(usersTab);
    await screen.findByText("School user directory");
    await screen.findByText("Page 1 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => {
      const mergedParams = new URLSearchParams();
      for (const call of onUrlUpdate.mock.calls) {
        const event = call[0] as { searchParams: URLSearchParams };
        for (const [k, v] of event.searchParams.entries()) {
          mergedParams.set(k, v);
        }
      }
      expect(mergedParams.get("q")).toBe("lib");
      expect(mergedParams.get("module")).toBe("finance");
      expect(mergedParams.get("role")).toBe("role-2");
      expect(mergedParams.get("tab")).toBe("users");
      expect(mergedParams.get("page")).toBe("2");
    });
  });
});
