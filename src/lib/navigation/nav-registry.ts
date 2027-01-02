export interface AppNavItem {
  id: string;
  href:
    | "/dashboard"
    | "/academic/years"
    | "/academic/classes"
    | "/academic/subjects"
    | "/timetable"
    | "/attendance"
    | "/assessment"
    | "/people/staff"
    | "/people/students"
    | "/people/parent-requests"
    | "/people/import"
    | "/people/link-child"
    | "/roles"
    | "/settings/security";
  labelKey:
    | "navDashboard"
    | "navAcademicYears"
    | "navAcademicClasses"
    | "navAcademicSubjects"
    | "navTimetable"
    | "navAttendance"
    | "navAssessment"
    | "navPeopleStaff"
    | "navPeopleStudents"
    | "navPeopleParentRequests"
    | "navPeopleImport"
    | "navPeopleLinkChild"
    | "navRoles"
    | "navSecurity";
  icon:
    | "dashboard"
    | "calendar"
    | "classes"
    | "subjects"
    | "timetable"
    | "attendance"
    | "assessment"
    | "staff"
    | "students"
    | "requests"
    | "import"
    | "linkChild"
    | "roles"
    | "security";
  requiredPermissions?: readonly string[];
  requiredRoles?: readonly string[];
  requiredFeature?: string;
}

/**
 * Navigation registry for Phase 15b.
 * Lists ONLY routes that exist in progresseye-web after 15b (zero dead links).
 * Gated by permission codes, role requirements (when endpoint is role-scoped), and enabled feature keys.
 */
export const APP_NAV_ITEMS: readonly AppNavItem[] = [
  {
    id: "dashboard",
    href: "/dashboard",
    labelKey: "navDashboard",
    icon: "dashboard",
  },
  {
    id: "academic-years",
    href: "/academic/years",
    labelKey: "navAcademicYears",
    icon: "calendar",
    requiredPermissions: ["academic.class.read", "academic.year.manage"],
  },
  {
    id: "academic-classes",
    href: "/academic/classes",
    labelKey: "navAcademicClasses",
    icon: "classes",
    requiredPermissions: ["academic.class.read"],
  },
  {
    id: "academic-subjects",
    href: "/academic/subjects",
    labelKey: "navAcademicSubjects",
    icon: "subjects",
    requiredPermissions: ["academic.class.read"],
  },
  {
    id: "timetable",
    href: "/timetable",
    labelKey: "navTimetable",
    icon: "timetable",
    requiredPermissions: [
      "timetable.slot.read",
      "timetable.leave.request",
      "timetable.leave.approve",
    ],
  },
  {
    id: "attendance",
    href: "/attendance",
    labelKey: "navAttendance",
    icon: "attendance",
    requiredPermissions: [
      "attendance.record.read",
      "attendance.record.write",
      "attendance.override.manage",
    ],
  },
  {
    id: "assessment",
    href: "/assessment",
    labelKey: "navAssessment",
    icon: "assessment",
    requiredPermissions: [
      "assessment.exam.read",
      "assessment.exam.write",
      "assessment.grade.manage",
      "assessment.grade.unlock",
    ],
  },
  {
    id: "people-staff",
    href: "/people/staff",
    labelKey: "navPeopleStaff",
    icon: "staff",
    requiredPermissions: ["people.staff.read"],
  },
  {
    id: "people-students",
    href: "/people/students",
    labelKey: "navPeopleStudents",
    icon: "students",
    requiredPermissions: ["people.student.read"],
  },
  {
    id: "people-parent-requests",
    href: "/people/parent-requests",
    labelKey: "navPeopleParentRequests",
    icon: "requests",
    requiredPermissions: ["people.student.write"],
  },
  {
    id: "people-import",
    href: "/people/import",
    labelKey: "navPeopleImport",
    icon: "import",
    requiredPermissions: ["people.student.write", "people.staff.write", "academic.class.write"],
  },
  {
    id: "people-link-child",
    href: "/people/link-child",
    labelKey: "navPeopleLinkChild",
    icon: "linkChild",
    requiredRoles: ["parent"],
  },
  {
    id: "roles",
    href: "/roles",
    labelKey: "navRoles",
    icon: "roles",
    requiredPermissions: ["identity.role.read"],
  },
  {
    id: "security",
    href: "/settings/security",
    labelKey: "navSecurity",
    icon: "security",
  },
];

export function filterNavItems(
  items: readonly AppNavItem[],
  effectivePermissions: readonly string[] | null,
  enabledFeatures: readonly string[] | null,
  actorRoles: readonly string[] | null = null,
): AppNavItem[] {
  const permSet = effectivePermissions ? new Set(effectivePermissions) : null;
  const featureSet = enabledFeatures ? new Set(enabledFeatures) : null;
  const roleSet = actorRoles ? new Set(actorRoles) : null;

  return items.filter((item) => {
    if (item.requiredPermissions && item.requiredPermissions.length > 0) {
      if (!permSet) return false;
      const hasAny = item.requiredPermissions.some((p) => permSet.has(p));
      if (!hasAny) return false;
    }
    if (item.requiredRoles && item.requiredRoles.length > 0) {
      if (!roleSet) return false;
      const hasRole = item.requiredRoles.some((r) => roleSet.has(r));
      if (!hasRole) return false;
    }
    if (item.requiredFeature) {
      if (!featureSet || !featureSet.has(item.requiredFeature)) return false;
    }
    return true;
  });
}

export interface DashboardCapabilitySpec {
  id: string;
  eyebrowKey: string;
  titleKey: string;
  bodyKey: string;
  anyPermissions: readonly string[];
  requiredFeature?: string;
}

export const DASHBOARD_CAPABILITIES: readonly DashboardCapabilitySpec[] = [
  {
    id: "identity",
    eyebrowKey: "cap.identityEyebrow",
    titleKey: "cap.identityTitle",
    bodyKey: "cap.identityBody",
    anyPermissions: [
      "identity.user.read",
      "identity.user.create",
      "identity.role.read",
      "identity.role.create",
      "identity.role.assign",
      "identity.audit.read",
    ],
  },
  {
    id: "tenancy",
    eyebrowKey: "cap.tenancyEyebrow",
    titleKey: "cap.tenancyTitle",
    bodyKey: "cap.tenancyBody",
    anyPermissions: ["tenancy.school.read", "tenancy.school.update", "tenancy.invite.create"],
  },
  {
    id: "academic",
    eyebrowKey: "cap.academicEyebrow",
    titleKey: "cap.academicTitle",
    bodyKey: "cap.academicBody",
    anyPermissions: [
      "academic.year.manage",
      "academic.class.read",
      "academic.class.write",
      "attendance.record.read",
      "attendance.record.write",
      "assessment.exam.read",
      "assessment.exam.write",
      "assessment.grade.manage",
    ],
  },
  {
    id: "people",
    eyebrowKey: "cap.peopleEyebrow",
    titleKey: "cap.peopleTitle",
    bodyKey: "cap.peopleBody",
    anyPermissions: [
      "people.student.read",
      "people.student.write",
      "people.staff.read",
      "people.staff.write",
    ],
  },
  {
    id: "finance",
    eyebrowKey: "cap.financeEyebrow",
    titleKey: "cap.financeTitle",
    bodyKey: "cap.financeBody",
    anyPermissions: [
      "finance.invoice.read",
      "finance.invoice.create",
      "finance.payment.record",
      "finance.payment.pay",
      "finance.report.read",
    ],
  },
  {
    id: "operations",
    eyebrowKey: "cap.operationsEyebrow",
    titleKey: "cap.operationsTitle",
    bodyKey: "cap.operationsBody",
    anyPermissions: [
      "communication.notice.read",
      "communication.notice.create",
      "operations.transport.read",
      "operations.transport.write",
      "operations.hostel.read",
      "operations.hostel.write",
      "documents.record.read",
      "documents.record.write",
    ],
  },
];

export function filterDashboardCapabilities(
  effectivePermissions: readonly string[],
  enabledFeatures: readonly string[],
): DashboardCapabilitySpec[] {
  const permSet = new Set(effectivePermissions);
  const featureSet = new Set(enabledFeatures);
  return DASHBOARD_CAPABILITIES.filter((cap) => {
    const hasPerm = cap.anyPermissions.some((p) => permSet.has(p));
    if (!hasPerm) return false;
    if (cap.requiredFeature && !featureSet.has(cap.requiredFeature)) return false;
    return true;
  });
}

export const SIDEBAR_COLLAPSED_COOKIE = "pe_sidebar_collapsed";

export function readSidebarCollapsedPreference(): boolean | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SIDEBAR_COLLAPSED_COOKIE}=`));
  if (!match) return null;
  const val = match.slice(SIDEBAR_COLLAPSED_COOKIE.length + 1);
  if (val === "true") return true;
  if (val === "false") return false;
  return null;
}

export function writeSidebarCollapsedPreference(collapsed: boolean): void {
  if (typeof document === "undefined") return;
  document.cookie = `${SIDEBAR_COLLAPSED_COOKIE}=${collapsed ? "true" : "false"}; Path=/; SameSite=Lax; Max-Age=31536000`;
}

export function isHiLocaleEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_HI_LOCALE === "true";
}
