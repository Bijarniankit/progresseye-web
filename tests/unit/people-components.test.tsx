import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { describe, expect, it, vi } from "vitest";
import { LinkChildView } from "@/components/people/link-child-view";
import { ParentRequestsReviewView } from "@/components/people/parent-requests-view";
import { mapPeopleError } from "@/components/people/people-shared";
import { StaffDirectoryView } from "@/components/people/staff-directory-view";
import { StudentProfileView } from "@/components/people/student-profile-view";
import { StudentsDirectoryView } from "@/components/people/students-directory-view";
import { ApiProblemError } from "@/lib/api/client";
import { ErrorCode } from "@/lib/api/generated/model";
import messages from "../../messages/en.json";

let mockPermissions: string[] = [
  "people.staff.read",
  "people.staff.write",
  "people.student.read",
  "people.student.write",
  "academic.class.read",
];
let mockRoles: string[] = ["principal", "parent"];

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

vi.mock("@/lib/academic/academic-year-context", () => ({
  useAcademicYear: () => ({
    years: [
      {
        id: "11111111-1111-4111-8111-111111111001",
        name: "AY 2026-27",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isCurrent: true,
        createdAt: "2026-04-01T00:00:00.000Z",
        updatedAt: "2026-04-01T00:00:00.000Z",
      },
    ],
    activeYear: null,
    selectedYear: null,
    selectedYearId: "11111111-1111-4111-8111-111111111001",
    setSelectedYearId: vi.fn(),
    isLoading: false,
    canViewYears: true,
    refetchYears: vi.fn(),
  }),
}));

const listStaffMock = vi.fn();
const deleteStaffMock = vi.fn();
const listStudentsMock = vi.fn();
const getStudentMock = vi.fn();
const linkGuardianMock = vi.fn();
const unlinkGuardianMock = vi.fn();
const createPhotoUploadUrlMock = vi.fn();
const confirmPhotoUploadMock = vi.fn();
const getPhotoReadUrlMock = vi.fn();
const submitParentReqMock = vi.fn();
const listParentReqsMock = vi.fn();
const reviewParentReqMock = vi.fn();

vi.mock("@/lib/api/generated/endpoints/identity-roles/identity-roles", () => ({
  useRoleControllerGetUsers: () => ({
    data: {
      items: [{ id: "u-parent", firstName: "Anjali", lastName: "Sharma" }],
      total: 1,
    },
    isLoading: false,
  }),
}));

vi.mock("@/lib/api/generated/endpoints/academic-structure/academic-structure", () => ({
  useAcademicControllerListSections: () => ({
    data: [
      {
        id: "44444444-4444-4444-8444-444444444001",
        displayName: "VIII-A",
      },
    ],
    isLoading: false,
  }),
}));

vi.mock("@/lib/api/generated/endpoints/people-directory/people-directory", () => ({
  getPeopleControllerListStaffQueryKey: () => ["staff"],
  getPeopleControllerListStudentsQueryKey: () => ["students"],
  getPeopleControllerGetStudentQueryKey: (id: string) => ["student", id],
  getPeopleControllerListParentConnectionRequestsQueryKey: () => ["parent-reqs"],
  usePeopleControllerListStaff: (params: unknown) => listStaffMock(params),
  peopleControllerCreateStaff: vi.fn(),
  peopleControllerUpdateStaff: vi.fn(),
  peopleControllerDeleteStaff: (...args: unknown[]) => deleteStaffMock(...args),
  usePeopleControllerListStudents: (params: unknown) => listStudentsMock(params),
  peopleControllerCreateStudent: vi.fn(),
  usePeopleControllerGetStudent: (id: string) => getStudentMock(id),
  peopleControllerUpdateStudent: vi.fn(),
  peopleControllerTransitionStudentStatus: vi.fn(),
  usePeopleControllerListGuardians: () => ({
    data: { items: [{ id: "g-2", firstName: "Sunita", lastName: "Rao" }] },
  }),
  peopleControllerCreateGuardian: vi.fn(),
  peopleControllerLinkGuardian: (...args: unknown[]) => linkGuardianMock(...args),
  peopleControllerUnlinkGuardian: (...args: unknown[]) => unlinkGuardianMock(...args),
  peopleControllerCreateEnrollment: vi.fn(),
  peopleControllerTransferEnrollmentSection: vi.fn(),
  peopleControllerCreatePhotoUploadUrl: (...args: unknown[]) => createPhotoUploadUrlMock(...args),
  peopleControllerConfirmPhotoUpload: (...args: unknown[]) => confirmPhotoUploadMock(...args),
  peopleControllerGetPhotoReadUrl: (...args: unknown[]) => getPhotoReadUrlMock(...args),
  peopleControllerSubmitParentConnectionRequest: (...args: unknown[]) =>
    submitParentReqMock(...args),
  usePeopleControllerListParentConnectionRequests: () => listParentReqsMock(),
  peopleControllerReviewParentConnectionRequest: (...args: unknown[]) =>
    reviewParentReqMock(...args),
}));

function renderWithProviders(ui: React.ReactElement, searchParams = "", client?: QueryClient) {
  const queryClient =
    client ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  return {
    queryClient,
    ...render(
      <NuqsTestingAdapter searchParams={searchParams}>
        <QueryClientProvider client={queryClient}>
          <NextIntlClientProvider locale="en" messages={messages}>
            {ui}
          </NextIntlClientProvider>
        </QueryClientProvider>
      </NuqsTestingAdapter>,
    ),
  };
}

describe("Phase 15b People UI Components", () => {
  it("never leaks student/guardian PII, admission numbers, or signed URLs in error text, console, or URL on failed upload and failed link", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const piiName = "Aarav SecretStudent";
    const piiGuardian = "Kavita SecretGuardian";
    const piiDob = "2014-05-12";
    const piiPhone = "+919876543210";
    const piiAdm = "2026/0099";
    const signedLeak = "https://minio.local/signed-secret-url?X-Amz-Signature=deadbeef";

    const err = new ApiProblemError(400, {
      code: ErrorCode.VALIDATION_ERROR,
      detail: `Failed for ${piiName} / ${piiGuardian} (${piiAdm}) DOB ${piiDob} phone ${piiPhone} url ${signedLeak}`,
      invalidParams: [{ name: "phone", reason: `Duplicate ${piiPhone} for ${piiName}` }],
    });

    const mapped = mapPeopleError(
      err,
      (k) => messages.app.people[k as keyof typeof messages.app.people] as string,
    );
    expect(mapped).toBe(messages.app.people.errorValidation);
    for (const secret of [piiName, piiGuardian, piiDob, piiPhone, piiAdm, signedLeak]) {
      expect(mapped).not.toContain(secret);
    }

    // Failed parent-link path
    mockRoles = ["parent"];
    submitParentReqMock.mockRejectedValueOnce(err);
    renderWithProviders(<LinkChildView />);
    fireEvent.change(screen.getByLabelText(/Admission number/i), { target: { value: piiAdm } });
    fireEvent.change(screen.getByLabelText(/Date of birth/i), { target: { value: piiDob } });
    fireEvent.change(screen.getByLabelText(/Relationship/i), { target: { value: "mother" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit request/i }));

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(messages.app.people.errorValidation);
      for (const secret of [piiName, piiGuardian, piiDob, piiPhone, piiAdm, signedLeak]) {
        expect(alert.textContent).not.toContain(secret);
      }
    });

    // Failed photo upload path (POST /photo/upload-url rejects with PII-filled detail)
    mockPermissions = ["people.student.read", "people.student.write"];
    getStudentMock.mockReturnValue({
      data: {
        id: "stu-1",
        admissionNumber: piiAdm,
        firstName: "Aarav",
        lastName: "Kumar",
        dateOfBirth: piiDob,
        gender: "male",
        status: "active",
        photoStatus: "none",
        guardians: [],
        enrollments: [],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    createPhotoUploadUrlMock.mockRejectedValueOnce(err);

    renderWithProviders(<StudentProfileView studentId="stu-1" />);
    fireEvent.click(screen.getByRole("tab", { name: "Photo" }));
    const fileInput = screen.getByLabelText(/Upload photo/i) as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File([new Uint8Array([0xff, 0xd8, 0xff])], "avatar.jpg", { type: "image/jpeg" }),
        ],
      },
    });

    await waitFor(() => {
      const alerts = screen.getAllByRole("alert");
      const lastAlert = alerts[alerts.length - 1];
      expect(lastAlert).toHaveTextContent(messages.app.people.errorValidation);
      for (const secret of [piiName, piiGuardian, piiDob, piiPhone, piiAdm, signedLeak]) {
        expect(lastAlert.textContent).not.toContain(secret);
      }
    });

    expect(window.location.href).not.toContain(piiAdm);
    expect(window.location.href).not.toContain(piiPhone);
    expect(window.location.href).not.toContain(signedLeak);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleLogSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
    consoleLogSpy.mockRestore();
  });

  it("maps staff employmentType to 'Full time', hides write controls from read-only roles, and confirms staff delete with consequence", async () => {
    mockPermissions = ["people.staff.read"];
    const refetchMock = vi.fn();
    listStaffMock.mockReturnValue({
      data: {
        items: [
          {
            id: "st-1",
            firstName: "Meera",
            lastName: "Nair",
            designation: "Teacher",
            department: "Science",
            employeeCode: "EMP-10",
            isActive: true,
            employmentType: "full_time",
            joiningDate: null,
            notes: null,
          },
        ],
        total: 1,
      },
      isLoading: false,
      isError: false,
      refetch: refetchMock,
    });

    renderWithProviders(<StaffDirectoryView />);
    expect(screen.getByText("Meera Nair")).toBeInTheDocument();
    expect(screen.getByText(/Full time/)).toBeInTheDocument();
    expect(screen.queryByText(/full_time/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add staff/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();

    mockPermissions = ["people.staff.read", "people.staff.write"];
    deleteStaffMock.mockResolvedValue({ deleted: true });
    renderWithProviders(<StaffDirectoryView />);
    fireEvent.click(screen.getByRole("button", { name: /Delete/i }));
    expect(
      screen.getByText(/Their profile will no longer appear in active staff lists/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(deleteStaffMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Delete/i }));
    const confirmDeleteBtns = screen.getAllByRole("button", { name: /^Delete$/i });
    fireEvent.click(confirmDeleteBtns[confirmDeleteBtns.length - 1]);
    await waitFor(() => {
      expect(deleteStaffMock).toHaveBeenCalledWith("st-1");
    });
  });

  it("syncs student list pagination/filters via nuqs, omits date of birth from rows, hides write controls, and has no Aadhaar", () => {
    mockPermissions = ["people.student.read", "academic.class.read"];
    listStudentsMock.mockReturnValue({
      data: {
        items: [
          {
            id: "stu-1",
            admissionNumber: "2026/0001",
            firstName: "Kabir",
            lastName: "Sharma",
            dateOfBirth: "2015-03-10",
            gender: "male",
            status: "active",
            photoStatus: "none",
            currentEnrollment: { sectionDisplayName: "VIII-A", rollNumber: 4 },
          },
        ],
        total: 40,
      },
      isLoading: false,
      isError: false,
    });

    renderWithProviders(<StudentsDirectoryView />, "?q=Kabir&status=active&page=2");
    expect(listStudentsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 2,
        limit: 20,
        search: "Kabir",
        status: "active",
      }),
    );
    expect(screen.queryByText(/10 Mar 2015/)).not.toBeInTheDocument();
    expect(screen.queryByText(/2015-03-10/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add student/i })).not.toBeInTheDocument();

    mockPermissions = ["people.student.read", "people.student.write", "academic.class.read"];
    renderWithProviders(<StudentsDirectoryView />);
    fireEvent.click(screen.getByRole("button", { name: /Add student/i }));
    expect(screen.getByLabelText(/^First name$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Guardian phone/i)).toBeInTheDocument();
    expect(screen.queryByText(/Aadhaar/i)).not.toBeInTheDocument();
  });

  it("shows redacted co-guardian contact on Guardians tab, confirms unlink with consequence, and clears signed photo URL from state/storage/cookies/cache when leaving Photo tab", async () => {
    mockPermissions = ["people.student.read", "people.student.write", "academic.class.read"];
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    unlinkGuardianMock.mockResolvedValue({ unlinked: true });

    getStudentMock.mockReturnValue({
      data: {
        id: "stu-1",
        admissionNumber: "2026/0001",
        firstName: "Kabir",
        lastName: "Sharma",
        dateOfBirth: "2015-03-10",
        gender: "male",
        status: "active",
        photoStatus: "ready",
        currentEnrollment: { sectionDisplayName: "VIII-A" },
        guardians: [
          {
            id: "sg-1",
            guardianId: "g-1",
            firstName: "Rohan",
            lastName: "Sharma",
            phone: null,
            email: null,
            relationship: "father",
            isPrimary: true,
            hasPortalAccess: true,
          },
          {
            id: "sg-2",
            guardianId: "g-2",
            firstName: "Anjali",
            lastName: "Sharma",
            phone: "+919876500001",
            email: "anjali@example.com",
            relationship: "mother",
            isPrimary: false,
            hasPortalAccess: true,
          },
        ],
        enrollments: [],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    const signedUrl = "https://minio.local/signed-photo-123";
    getPhotoReadUrlMock.mockResolvedValue({ signedUrl, expiresInSeconds: 300 });
    createPhotoUploadUrlMock.mockResolvedValue({
      intentId: "intent-1",
      url: "https://minio.local/upload",
      fields: { key: "photos/stu-1/raw" },
      maxSizeBytes: 5 * 1024 * 1024,
      expiresInSeconds: 300,
    });
    confirmPhotoUploadMock.mockResolvedValue({ intentId: "intent-1", photoStatus: "pending" });

    const { queryClient } = renderWithProviders(<StudentProfileView studentId="stu-1" />);

    fireEvent.click(screen.getByRole("tab", { name: "Guardians" }));
    expect(screen.getByText(/Contact details restricted/i)).toBeInTheDocument();
    expect(screen.getByText(/\+919876500001/)).toBeInTheDocument();

    const unlinkButtons = screen.getAllByRole("button", { name: /Unlink/i });
    fireEvent.click(unlinkButtons[0]);
    expect(
      screen.getByText(/They will lose portal access to this student's records/i),
    ).toBeInTheDocument();
    const confirmUnlinkBtns = screen.getAllByRole("button", { name: /^Unlink$/i });
    fireEvent.click(confirmUnlinkBtns[confirmUnlinkBtns.length - 1]);
    await waitFor(() => {
      expect(unlinkGuardianMock).toHaveBeenCalledWith("stu-1", "g-1");
    });

    fireEvent.click(screen.getByRole("tab", { name: "Photo" }));
    await waitFor(() => {
      expect(screen.getByRole("img")).toHaveAttribute("src", signedUrl);
    });
    expect(document.cookie).not.toContain(signedUrl);
    const cachedValues = JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
    );
    expect(cachedValues).not.toContain(signedUrl);

    fireEvent.click(screen.getByRole("tab", { name: "Overview" }));
    await waitFor(() => {
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });

    fetchSpy.mockRestore();
  });

  it("shows identical generic confirmation on LinkChildView whether matched or unmatched, and restricts form to parent role", async () => {
    mockRoles = ["teacher"];
    renderWithProviders(<LinkChildView />);
    expect(screen.getByText(/Parent account required/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit request/i })).not.toBeInTheDocument();

    mockRoles = ["parent"];
    submitParentReqMock
      .mockResolvedValueOnce({
        message:
          "If the details match an enrolled student, your request has been queued for review.",
      })
      .mockResolvedValueOnce({
        message:
          "If the details match an enrolled student, your request has been queued for review.",
      });

    renderWithProviders(<LinkChildView />);
    const relSelect = screen.getByLabelText(/Relationship/i) as HTMLSelectElement;
    expect(relSelect.value).toBe("");
    fireEvent.change(screen.getByLabelText(/Admission number/i), {
      target: { value: "2026/0001" },
    });
    fireEvent.change(screen.getByLabelText(/Date of birth/i), {
      target: { value: "2015-03-10" },
    });
    fireEvent.change(relSelect, { target: { value: "mother" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit request/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        messages.app.people.linkChild.submittedMessage,
      );
    });
    const matchedText = screen.getByRole("status").textContent;

    fireEvent.change(screen.getByLabelText(/Admission number/i), {
      target: { value: "9999/9999" },
    });
    fireEvent.change(screen.getByLabelText(/Date of birth/i), {
      target: { value: "2018-01-01" },
    });
    fireEvent.change(relSelect, { target: { value: "father" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit request/i }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toBe(matchedText);
    });
  });

  it("hides Edit profile, Change status, Link guardian, and Unlink buttons for parent role on StudentProfileView", () => {
    mockPermissions = ["people.student.read"];
    mockRoles = ["parent"];
    getStudentMock.mockReturnValue({
      data: {
        id: "stu-1",
        admissionNumber: "2026/0001",
        firstName: "Kabir",
        lastName: "Sharma",
        dateOfBirth: "2015-03-10",
        gender: "male",
        status: "active",
        photoStatus: "none",
        currentEnrollment: { sectionDisplayName: "VIII-A" },
        guardians: [
          {
            id: "sg-1",
            guardianId: "g-1",
            firstName: "Rohan",
            lastName: "Sharma",
            phone: null,
            email: null,
            relationship: "father",
            isPrimary: true,
            hasPortalAccess: true,
          },
        ],
        enrollments: [],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    renderWithProviders(<StudentProfileView studentId="stu-1" />);
    expect(screen.queryByRole("button", { name: /Edit profile/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Change status/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Guardians" }));
    expect(screen.getByText(/Contact details restricted/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Link guardian/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Unlink/i })).not.toBeInTheDocument();
  });

  it("shows requester name, matched student/section, and confirm dialogs on ParentRequestsReviewView", async () => {
    mockPermissions = ["people.student.read", "people.student.write", "identity.user.read"];
    mockRoles = ["principal"];
    listStudentsMock.mockReturnValue({
      data: {
        items: [
          {
            id: "stu-1",
            firstName: "Kabir",
            lastName: "Sharma",
            currentEnrollment: { sectionDisplayName: "VIII-A" },
          },
        ],
        total: 1,
      },
      isLoading: false,
    });
    listParentReqsMock.mockReturnValue({
      data: [
        {
          id: "req-1",
          parentUserId: "u-parent",
          submittedAdmissionNumber: "2026/0001",
          submittedDateOfBirth: "2015-03-10",
          relationship: "mother",
          matchedStudentId: "stu-1",
          status: "pending",
          createdAt: "2026-04-01T00:00:00.000Z",
        },
        {
          id: "req-2",
          parentUserId: "u-parent",
          submittedAdmissionNumber: "9999/9999",
          submittedDateOfBirth: "2018-01-01",
          relationship: "father",
          matchedStudentId: null,
          status: "pending",
          createdAt: "2026-04-01T00:00:00.000Z",
        },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    reviewParentReqMock.mockResolvedValue({ id: "req-1", status: "approved" });

    renderWithProviders(<ParentRequestsReviewView />);
    expect(screen.getAllByText(/Requested by: Anjali Sharma/i).length).toBe(2);
    expect(screen.getByText(/Matched student: Kabir Sharma \(VIII-A\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /^Approve$/i })[0]);
    expect(
      screen.getByText(/This parent will be able to see this student's records/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(reviewParentReqMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: /^Approve$/i })[0]);
    const approveBtns = screen.getAllByRole("button", { name: /^Approve$/i });
    fireEvent.click(approveBtns[approveBtns.length - 1]);
    await waitFor(() => {
      expect(reviewParentReqMock).toHaveBeenCalledWith("req-1", { decision: "approve" });
    });

    fireEvent.click(screen.getAllByRole("button", { name: /^Reject$/i })[1]);
    expect(
      screen.getByText(/The parent will not be granted access to this student's records/i),
    ).toBeInTheDocument();
  });
});
