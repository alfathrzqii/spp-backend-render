import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { IStudentRepository } from "../../domain/repositories/IStudentRepository.js";
import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import type { IReRegistrationTariffRepository } from "../../domain/repositories/IReRegistrationTariffRepository.js";
import type { IExtraEquipmentTariffRepository } from "../../domain/repositories/IExtraEquipmentTariffRepository.js";
import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import type { ISdExtracurricularRepository } from "../../domain/repositories/ISdExtracurricularRepository.js";
import { DeleteSppTariffUseCase } from "./DeleteSppTariffUseCase.js";
import { DeleteReRegistrationTariffUseCase } from "./DeleteReRegistrationTariffUseCase.js";
import { DeleteExtraEquipmentTariffUseCase } from "./DeleteExtraEquipmentTariffUseCase.js";
import { DeleteFulldayTariffUseCase } from "./DeleteFulldayTariffUseCase.js";
import { DeleteSdExtracurricularUseCase } from "./DeleteSdExtracurricularUseCase.js";
import { ConflictError } from "../../domain/errors/AppError.js";

describe("Tariff & Extracurricular Delete Guards", () => {
  const mockStudentRepo = mockDeep<IStudentRepository>();
  const mockSppRepo = mockDeep<ISppTariffRepository>();
  const mockReRegRepo = mockDeep<IReRegistrationTariffRepository>();
  const mockExtraRepo = mockDeep<IExtraEquipmentTariffRepository>();
  const mockFulldayRepo = mockDeep<IFulldayTariffRepository>();
  const mockSdExtraRepo = mockDeep<ISdExtracurricularRepository>();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should block deleting SPP tariff when active students use it and allow when 0", async () => {
    const useCase = new DeleteSppTariffUseCase(mockSppRepo, mockStudentRepo);
    mockSppRepo.findById.mockResolvedValue({ id: 1, schoolUnitId: 3, enrollmentYear: 2026 } as any);

    mockStudentRepo.countActiveByUnitAndYear.mockResolvedValueOnce(5);
    await expect(useCase.execute(1)).rejects.toThrow(ConflictError);
    expect(mockSppRepo.delete).not.toHaveBeenCalled();

    mockStudentRepo.countActiveByUnitAndYear.mockResolvedValueOnce(0);
    await useCase.execute(1);
    expect(mockSppRepo.delete).toHaveBeenCalledWith(1);
  });

  it("should block deleting Fullday tariff only when active fullday students exist", async () => {
    const useCase = new DeleteFulldayTariffUseCase(mockFulldayRepo, mockStudentRepo);
    mockFulldayRepo.findById.mockResolvedValue({ id: 2, schoolUnitId: 1, enrollmentYear: 2026 } as any);

    mockStudentRepo.countActiveByUnitAndYear.mockResolvedValueOnce(3);
    await expect(useCase.execute(2)).rejects.toThrow(ConflictError);
    expect(mockStudentRepo.countActiveByUnitAndYear).toHaveBeenCalledWith(1, 2026, { isFullday: true });
    expect(mockFulldayRepo.delete).not.toHaveBeenCalled();
  });

  it("should block deleting ReRegistration and ExtraEquipment tariffs when active students exist", async () => {
    const reRegUseCase = new DeleteReRegistrationTariffUseCase(mockReRegRepo, mockStudentRepo);
    const extraUseCase = new DeleteExtraEquipmentTariffUseCase(mockExtraRepo, mockStudentRepo);
    mockReRegRepo.findById.mockResolvedValue({ id: 3, schoolUnitId: 2, enrollmentYear: 2026 } as any);
    mockExtraRepo.findById.mockResolvedValue({ id: 4, schoolUnitId: 2, enrollmentYear: 2026 } as any);
    mockStudentRepo.countActiveByUnitAndYear.mockResolvedValue(2);

    await expect(reRegUseCase.execute(3)).rejects.toThrow(ConflictError);
    await expect(extraUseCase.execute(4)).rejects.toThrow(ConflictError);
  });

  it("should block deleting SD extracurricular when active students are enrolled", async () => {
    const useCase = new DeleteSdExtracurricularUseCase(mockSdExtraRepo, mockStudentRepo);
    mockSdExtraRepo.findById.mockResolvedValue({ id: 7, name: "Pramuka", fee: 50000 } as any);

    mockStudentRepo.countActiveBySdExtracurricularId.mockResolvedValueOnce(4);
    await expect(useCase.execute(7)).rejects.toThrow(ConflictError);
    expect(mockSdExtraRepo.delete).not.toHaveBeenCalled();

    mockStudentRepo.countActiveBySdExtracurricularId.mockResolvedValueOnce(0);
    await useCase.execute(7);
    expect(mockSdExtraRepo.delete).toHaveBeenCalledWith(7);
  });
});
