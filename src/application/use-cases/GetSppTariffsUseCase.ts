import type { ISppTariffRepository } from "../../domain/repositories/ISppTariffRepository.js";
import { SppTariff } from "../../domain/entities/SppTariff.js";
import { resolveReadUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export class GetSppTariffsUseCase {
  constructor(private sppTariffRepository: ISppTariffRepository) {}

  async execute(filter?: { schoolUnitId?: number }, actor?: ScopedActor): Promise<SppTariff[]> {
    const unitId = resolveReadUnitScope(actor, filter?.schoolUnitId);
    return await this.sppTariffRepository.findAll(
      unitId !== undefined ? { schoolUnitId: unitId } : undefined
    );
  }
}
