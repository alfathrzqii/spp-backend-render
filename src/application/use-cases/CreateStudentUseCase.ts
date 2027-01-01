import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { IUserRepository } from "../../domain/repositories/IUserRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IPasswordHasher } from "../ports/IPasswordHasher.js";
import type { Student } from "../../domain/entities/Student.js";
import { BadRequestError } from "../../domain/errors/AppError.js";
import { formatBirthDateToDefaultPassword } from "../../domain/services/ParentPasswordHelper.js";
import { resolveWriteUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export interface CreateStudentRequest {
  studentNumber: string;
  name: string;
  className: string;
  schoolUnitId: number;
  enrollmentYear: number;
  discountAmount: number;
  discountEquipment?: number;
  discountExtracurricular?: number;
  registrationStatus?: string;
  isFullday?: boolean;
  birthDate?: string | null | undefined;
  parentName: string;
  parentEmail?: string;
  parentPhoneNumber: string;
  sdExtracurricularIds?: number[];
  actor?: ScopedActor | undefined;
}

export class CreateStudentUseCase {
  constructor(
    private studentRepository: IStudentRepository,
    private userRepository: IUserRepository,
    private sppTariffRepository: ISppTariffRepository,
    private passwordHasher: IPasswordHasher
  ) {}

  async execute(data: CreateStudentRequest): Promise<Student> {
    resolveWriteUnitScope(data.actor, data.schoolUnitId, {
      requireMatch: true,
      mismatchMessage:
        "Akses ditolak: Anda tidak memiliki otoritas untuk mendaftarkan siswa di unit sekolah ini",
    });

    // 1. Cek duplikasi studentNumber
    const existingStudent = await this.studentRepository.findByStudentNumber(
      data.studentNumber
    );
    if (existingStudent) {
      throw new BadRequestError("Gagal: Nomor induk siswa (NIS) sudah terdaftar");
    }

    // 2. Cek ketersediaan tarif dasar
    let tariff = await this.sppTariffRepository.findByUnitAndYear(
      data.schoolUnitId,
      data.enrollmentYear
    );
    if (!tariff) {
      tariff = await this.sppTariffRepository.create({
        schoolUnitId: data.schoolUnitId,
        enrollmentYear: data.enrollmentYear,
        amount: 150000,
        developmentFee: 0,
        reRegistrationFee: 0,
        equipmentFee: 0,
        extracurricularFee: 0,
        uniformFee: 0,
      });
    }

    // 3. Periksa akun parent (berdasarkan nomor HP)
    const existingParent = await this.userRepository.findByPhoneNumber(
      data.parentPhoneNumber
    );

    let parentId: number | undefined;
    let parentDataToCreate:
      | { name: string; email: string; phoneNumber: string; passwordHash: string }
      | undefined;

    if (existingParent) {
      if (existingParent.role !== "PARENT") {
        throw new BadRequestError(
          "Nomor HP tersebut sudah terdaftar pada akun staf/admin dan tidak dapat ditautkan sebagai wali murid"
        );
      }
      parentId = existingParent.id;
    } else {
      const defaultPassword = formatBirthDateToDefaultPassword(data.birthDate);
      const passwordHash = await this.passwordHasher.hash(defaultPassword);
      parentDataToCreate = {
        name: data.parentName,
        email: data.parentEmail || `${data.parentPhoneNumber}@sekolah.id`, // Fallback email jika tidak ada
        phoneNumber: data.parentPhoneNumber,
        passwordHash,
      };
    }

    // 4. Simpan data siswa
    const studentPayload: any = {
      studentNumber: data.studentNumber,
      name: data.name,
      className: data.className,
      schoolUnitId: data.schoolUnitId,
      enrollmentYear: data.enrollmentYear,
      discountAmount: Math.max(0, data.discountAmount || 0),
      discountEquipment: Math.max(0, data.discountEquipment || 0),
      discountExtracurricular: Math.max(0, data.discountExtracurricular || 0),
      registrationStatus: data.registrationStatus || "BARU",
      isFullday: data.isFullday ?? false,
      parentId: parentId as any,
      status: "ACTIVE",
    };
    if (data.sdExtracurricularIds !== undefined) {
      studentPayload.sdExtracurricularIds = data.sdExtracurricularIds;
    }

    return this.studentRepository.create(
      studentPayload,
      parentDataToCreate
    );
  }
}
