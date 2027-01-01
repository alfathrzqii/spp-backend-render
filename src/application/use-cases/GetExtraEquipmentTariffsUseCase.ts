import type { IExtraEquipmentTariffRepository } from "../../domain/repositories/IExtraEquipmentTariffRepository.js";
import { ExtraEquipmentTariff } from "../../domain/entities/ExtraEquipmentTariff.js";
import { resolveReadUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export class GetExtraEquipmentTariffsUseCase {
  constructor(private extraEquipmentTariffRepository: IExtraEquipmentTariffRepository) {}

  async execute(
    filter?: { schoolUnitId?: number },
    actor?: ScopedActor
  ): Promise<ExtraEquipmentTariff[]> {
    const unitId = resolveReadUnitScope(actor, filter?.schoolUnitId);
    return await this.extraEquipmentTariffRepository.findAll(
      unitId !== undefined ? { schoolUnitId: unitId } : undefined
    );
  }
}
