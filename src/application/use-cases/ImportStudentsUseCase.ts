import type { IPasswordHasher } from "../ports/IPasswordHasher.js";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { ISchoolUnitRepository } from "../../domain/repositories/ISchoolUnitRepository.js";
import { formatBirthDateToDefaultPassword } from "../../domain/services/ParentPasswordHelper.js";

export interface ImportStudentRow {
  nis?: string | number;
  studentNumber?: string | number;
  nama?: string;
  name?: string;
  nama_ortu?: string;
  parentName?: string;
  kelas?: string;
  className?: string;
  unit?: string;
  schoolUnitName?: string;
  angkatan?: string | number;
  enrollmentYear?: string | number;
  diskon?: string | number;
  discountAmount?: string | number;
  discountPercentage?: string | number;
  diskon_peralatan?: string | number;
  discountEquipment?: string | number;
  diskon_ekskul?: string | number;
  discountExtracurricular?: string | number;
  tanggal_lahir?: string;
  birthDate?: string;
  hp_ortu?: string;
  parentPhoneNumber?: string;
  email_ortu?: string;
  parentEmail?: string;
}

export interface ImportStudentsResult {
  successCount: number;
  failedCount: number;
  errors: string[];
}

export class ImportStudentsUseCase {
  constructor(
    private passwordHasher: IPasswordHasher,
    private studentRepository: IStudentRepository,
    private schoolUnitRepository: ISchoolUnitRepository
  ) {}

  private getUnitIdByName(name: string): number {
    const clean = name.trim().toUpperCase();
    if (clean.includes("KB")) return 1;
    if (clean.includes("RA")) return 2;
    if (clean.includes("SD")) return 3;
    if (clean.includes("TPA")) return 4;
    return 3;
  }

  async execute(
    rows: ImportStudentRow[],
    user: { role: string; schoolUnitId: number | null }
  ): Promise<ImportStudentsResult> {
    let successCount = 0;
    let failedCount = 0;
    const errors: string[] = [];
    const passwordHashCache = new Map<string, string>();
    const ensuredUnitIds = new Set<number>();

    for (let index = 0; index < rows.length; index++) {
      const row = rows[index]!;
      try {
        let studentNumber = (row.nis || row.studentNumber || "").toString().trim();
        let name = (row.nama || row.name || row.nama_ortu || row.parentName || "").toString().trim();
        const className = (row.kelas || row.className || "N/A").toString().trim();
        const unitName = (row.unit || row.schoolUnitName || "SD").toString().trim();
        const enrollmentYearStr = (row.angkatan || row.enrollmentYear || new Date().getFullYear()).toString().trim();
        const discountStr = (row.diskon || row.discountAmount || row.discountPercentage || "0").toString().trim();
        const discountEquipmentStr = (row.diskon_peralatan || row.discountEquipment || "0").toString().trim();
        const discountExtracurricularStr = (row.diskon_ekskul || row.discountExtracurricular || "0").toString().trim();
        const birthDate = (row.tanggal_lahir || row.birthDate || "").toString().trim();
        const parentName = (row.nama_ortu || row.parentName || `Wali dari ${name}`).toString().trim();
        let parentPhoneNumber = (row.hp_ortu || row.parentPhoneNumber || "").toString().trim();
        const parentEmail = (row.email_ortu || row.parentEmail || "").toString().trim();

        if (!name) {
          name = `Siswa ${index + 1}`;
        }

        if (!studentNumber) {
          const cleanClass = className.toUpperCase().replace(/[^A-Z]/g, "") || "KB";
          studentNumber = `${cleanClass}-${new Date().getFullYear()}-${String(index + 1).padStart(3, "0")}`;
        }

        if (!parentPhoneNumber) {
          parentPhoneNumber = `089999999${String(index + 1).padStart(3, "0")}`;
        }

        const schoolUnitId = this.getUnitIdByName(unitName);
        const enrollmentYear = Number(enrollmentYearStr) || new Date().getFullYear();
        const discountAmount = Math.max(0, Number(discountStr) || 0);
        const discountEquipment = Math.max(0, Number(discountEquipmentStr) || 0);
        const discountExtracurricular = Math.max(0, Number(discountExtracurricularStr) || 0);

        if (user.role === "UNIT_ADMIN" && schoolUnitId !== user.schoolUnitId) {
          throw new Error(`Akses ditolak: Baris ${index + 1} berada pada unit yang berbeda dari kewenangan Anda`);
        }

        if (user.role === "UNIT_ADMIN") {
          const existingStudent = await this.studentRepository.findByStudentNumber(studentNumber);
          if (existingStudent && existingStudent.schoolUnitId !== user.schoolUnitId) {
            throw new Error(
              `Akses ditolak: NIS ${studentNumber} sudah terdaftar pada unit sekolah lain`
            );
          }
        }

        // Ensure school unit exists in master data once per unit per batch
        if (!ensuredUnitIds.has(schoolUnitId)) {
          await this.schoolUnitRepository.ensureExists(schoolUnitId, unitName);
          ensuredUnitIds.add(schoolUnitId);
        }

        const defaultPassword = formatBirthDateToDefaultPassword(birthDate);
        let passwordHash = passwordHashCache.get(defaultPassword);
        if (!passwordHash) {
          passwordHash = await this.passwordHasher.hash(defaultPassword);
          passwordHashCache.set(defaultPassword, passwordHash);
        }

        await this.studentRepository.importStudentWithParent({
          studentNumber,
          name,
          className,
          schoolUnitId,
          enrollmentYear,
          discountAmount,
          discountEquipment,
          discountExtracurricular,
          birthDate,
          parentName,
          parentPhoneNumber,
          parentEmail,
          parentPasswordHash: passwordHash,
        });

        successCount++;
      } catch (err: any) {
        failedCount++;
        errors.push(`Baris ${index + 1}: ${err.message}`);
      }
    }

    return {
      successCount,
      failedCount,
      errors,
    };
  }
}
