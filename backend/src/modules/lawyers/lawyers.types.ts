import type { LawyerAvailability } from '@prisma/client';

export interface LawyerDto {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  roleName: string;
  membershipStatus: string;
  designation: string | null;
  barEnrollmentNo: string | null;
  barCouncilState: string | null;
  enrollmentYear: number | null;
  qualifications: string | null;
  practiceAreas: string[];
  availabilityStatus: LawyerAvailability;
  maxActiveCases: number | null;
  isActive: boolean;
  createdAt: Date;
  workload: { activeCases: number; upcomingHearings: number; openTasks: number };
}

export interface StaffDto {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  roleName: string;
  designation: string;
  department: string | null;
  isActive: boolean;
  createdAt: Date;
}
