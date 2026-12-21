"use client";

import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import {
  getAcademicControllerListYearsQueryKey,
  useAcademicControllerListYears,
} from "@/lib/api/generated/endpoints/academic-structure/academic-structure";
import type { AcademicYearResponseDto } from "@/lib/api/generated/model";

export interface AcademicYearContextValue {
  years: AcademicYearResponseDto[];
  activeYear: AcademicYearResponseDto | null;
  selectedYear: AcademicYearResponseDto | null;
  selectedYearId: string | null;
  setSelectedYearId: (yearId: string) => void;
  isLoading: boolean;
  canViewYears: boolean;
  refetchYears: () => Promise<void>;
}

const AcademicYearContext = React.createContext<AcademicYearContextValue | null>(null);

export function AcademicYearProvider({
  children,
  effectivePermissions,
  isTwoFactorRequired,
}: {
  children: React.ReactNode;
  effectivePermissions: readonly string[];
  isTwoFactorRequired: boolean;
}) {
  const queryClient = useQueryClient();
  const canViewYears =
    !isTwoFactorRequired &&
    (effectivePermissions.includes("academic.class.read") ||
      effectivePermissions.includes("academic.year.manage"));

  const yearsQuery = useAcademicControllerListYears(
    { page: 1, limit: 50 },
    {
      query: {
        enabled: canViewYears,
        retry: false,
      },
    },
  );

  const years = yearsQuery.data ?? [];
  const activeYear = React.useMemo(
    () => years.find((y) => y.isCurrent) ?? years[0] ?? null,
    [years],
  );

  const [overrideYearId, setOverrideYearId] = React.useState<string | null>(null);

  const selectedYear = React.useMemo(() => {
    if (overrideYearId) {
      const matched = years.find((y) => y.id === overrideYearId);
      if (matched) return matched;
    }
    return activeYear;
  }, [overrideYearId, years, activeYear]);

  const refetchYears = React.useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: getAcademicControllerListYearsQueryKey(),
    });
    await yearsQuery.refetch();
  }, [queryClient, yearsQuery]);

  const value = React.useMemo<AcademicYearContextValue>(
    () => ({
      years,
      activeYear,
      selectedYear,
      selectedYearId: selectedYear?.id ?? null,
      setSelectedYearId: setOverrideYearId,
      isLoading: yearsQuery.isLoading,
      canViewYears,
      refetchYears,
    }),
    [years, activeYear, selectedYear, yearsQuery.isLoading, canViewYears, refetchYears],
  );

  return <AcademicYearContext.Provider value={value}>{children}</AcademicYearContext.Provider>;
}

export function useAcademicYear(): AcademicYearContextValue {
  const ctx = React.useContext(AcademicYearContext);
  if (!ctx) {
    throw new Error("useAcademicYear must be used within AcademicYearProvider");
  }
  return ctx;
}
