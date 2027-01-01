import type { IFulldayTariffRepository } from "../../domain/repositories/IFulldayTariffRepository.js";
import { FulldayTariff } from "../../domain/entities/FulldayTariff.js";
import { resolveReadUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export class GetFulldayTariffsUseCase {
  constructor(private fulldayTariffRepository: IFulldayTariffRepository) {}

  async execute(filter?: { schoolUnitId?: number }, actor?: ScopedActor): Promise<FulldayTariff[]> {
    const unitId = resolveReadUnitScope(actor, filter?.schoolUnitId);
    return this.fulldayTariffRepository.findAll(
      unitId !== undefined ? { schoolUnitId: unitId } : undefined
    );
  }
}
