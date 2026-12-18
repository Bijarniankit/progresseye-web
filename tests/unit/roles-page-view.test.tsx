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
    <NuqsTestingAdapter searchParams={searchParams} onUrlUpdate={onUrlUpdate}>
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
});
