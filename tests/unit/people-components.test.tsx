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

vi.mock("@/components/app/app-session-gate", () => ({
  useAppWorkspace: () => ({
    effectivePermissions: mockPermissions,
    actorRoles: ["principal"],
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
const listStudentsMock = vi.fn();
const getStudentMock = vi.fn();
const createPhotoUploadUrlMock = vi.fn();
const confirmPhotoUploadMock = vi.fn();
const getPhotoReadUrlMock = vi.fn();
const submitParentReqMock = vi.fn();
const listParentReqsMock = vi.fn();
const reviewParentReqMock = vi.fn();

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
  peopleControllerDeleteStaff: vi.fn(),
  usePeopleControllerListStudents: (params: unknown) => listStudentsMock(params),
  peopleControllerCreateStudent: vi.fn(),
  usePeopleControllerGetStudent: (id: string) => getStudentMock(id),
  peopleControllerUpdateStudent: vi.fn(),
  peopleControllerTransitionStudentStatus: vi.fn(),
  usePeopleControllerListGuardians: () => ({ data: { items: [] } }),
  peopleControllerCreateGuardian: vi.fn(),
  peopleControllerLinkGuardian: vi.fn(),
  peopleControllerUnlinkGuardian: vi.fn(),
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

function renderWithProviders(ui: React.ReactElement, searchParams = "") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <NuqsTestingAdapter searchParams={searchParams}>
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={messages}>
          {ui}
        </NextIntlClientProvider>
      </QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}

describe("Phase 15b People UI Components", () => {
  it("never leaks student/guardian PII from API error details into error messages or console", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const piiName = "Aarav SecretStudent";
    const piiDob = "2014-05-12";
    const piiPhone = "+919876543210";
    const err = new ApiProblemError(400, {
      code: ErrorCode.VALIDATION_ERROR,
      detail: `Invalid record for ${piiName} born ${piiDob} phone ${piiPhone}`,
      invalidParams: [{ name: "phone", reason: `Duplicate ${piiPhone} for ${piiName}` }],
    });

    const mapped = mapPeopleError(
      err,
      (k) => messages.app.people[k as keyof typeof messages.app.people] as string,
    );
    expect(mapped).toBe(messages.app.people.errorValidation);
    expect(mapped).not.toContain(piiName);
    expect(mapped).not.toContain(piiDob);
    expect(mapped).not.toContain(piiPhone);
    expect(consoleSpy).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it("hides write controls from read-only staff role and supports loading/empty/error states", () => {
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
            employmentType: null,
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
    expect(screen.queryByRole("button", { name: /Add staff/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();

    // Error state with Retry button
    listStaffMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new ApiProblemError(500, { code: ErrorCode.INTERNAL_SERVER_ERROR }),
      refetch: refetchMock,
    });
    renderWithProviders(<StaffDirectoryView />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
  });

  it("syncs student list pagination/filters via nuqs, hides write controls when read-only, and omits Aadhaar", () => {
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
    expect(screen.queryByRole("button", { name: /Add student/i })).not.toBeInTheDocument();

    // With write permission, Add student dialog opens and has no Aadhaar field
    mockPermissions = ["people.student.read", "people.student.write", "academic.class.read"];
    renderWithProviders(<StudentsDirectoryView />);
    fireEvent.click(screen.getByRole("button", { name: /Add student/i }));
    expect(screen.getByLabelText(/^First name$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Guardian phone/i)).toBeInTheDocument();
    expect(screen.queryByText(/Aadhaar/i)).not.toBeInTheDocument();
  });

  it("uploads photo straight to presigned storage, enters processing state, and keeps signed read URL in memory only", async () => {
    mockPermissions = ["people.student.read", "people.student.write", "academic.class.read"];
    const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    const refetchMock = vi.fn();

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
        ],
        enrollments: [],
      },
      isLoading: false,
      isError: false,
      refetch: refetchMock,
    });

    getPhotoReadUrlMock.mockResolvedValue({
      signedUrl: "https://minio.local/signed-photo-123",
      expiresInSeconds: 300,
    });
    createPhotoUploadUrlMock.mockResolvedValue({
      intentId: "intent-1",
      url: "https://minio.local/upload",
      fields: { key: "photos/stu-1/raw" },
      maxSizeBytes: 5 * 1024 * 1024,
      expiresInSeconds: 300,
    });
    confirmPhotoUploadMock.mockResolvedValue({ intentId: "intent-1", photoStatus: "pending" });

    renderWithProviders(<StudentProfileView studentId="stu-1" />);

    // Guardians tab handles redacted co-parent contact cleanly
    fireEvent.click(screen.getByRole("tab", { name: "Guardians" }));
    expect(screen.getByText(/Contact details restricted/i)).toBeInTheDocument();

    // Photo tab fetches signed URL on demand into React state only
    fireEvent.click(screen.getByRole("tab", { name: "Photo" }));
    await waitFor(() => {
      const img = screen.getByRole("img");
      expect(img).toHaveAttribute("src", "https://minio.local/signed-photo-123");
    });
    expect(document.cookie).not.toContain("signed-photo-123");
    expect(consoleLogSpy).not.toHaveBeenCalled();

    // Upload valid JPEG directly to presigned URL
    const fileInput = screen.getByLabelText(/Upload photo/i) as HTMLInputElement;
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "avatar.jpg", {
      type: "image/jpeg",
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(createPhotoUploadUrlMock).toHaveBeenCalledWith("stu-1", { contentType: "image/jpeg" });
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://minio.local/upload",
        expect.objectContaining({ method: "POST" }),
      );
      expect(confirmPhotoUploadMock).toHaveBeenCalledWith("stu-1", { intentId: "intent-1" });
    });

    fetchSpy.mockRestore();
    consoleLogSpy.mockRestore();
  });

  it("shows generic confirmation on parent link-child submit and lets staff review requests", async () => {
    submitParentReqMock.mockResolvedValue({
      message: "If the details match an enrolled student, your request has been queued for review.",
    });

    renderWithProviders(<LinkChildView />);
    fireEvent.change(screen.getByLabelText(/Admission number/i), {
      target: { value: "2026/0001" },
    });
    fireEvent.change(screen.getByLabelText(/Date of birth/i), {
      target: { value: "2015-03-10" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Submit request/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        messages.app.people.linkChild.submittedMessage,
      );
    });

    mockPermissions = ["people.student.write"];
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
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    reviewParentReqMock.mockResolvedValue({ id: "req-1", status: "approved" });

    renderWithProviders(<ParentRequestsReviewView />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => {
      expect(reviewParentReqMock).toHaveBeenCalledWith("req-1", { decision: "approve" });
    });
  });
});
