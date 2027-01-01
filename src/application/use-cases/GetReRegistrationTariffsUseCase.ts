import type { IReRegistrationTariffRepository } from "../../domain/repositories/IReRegistrationTariffRepository.js";
import { ReRegistrationTariff } from "../../domain/entities/ReRegistrationTariff.js";
import { resolveReadUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export class GetReRegistrationTariffsUseCase {
  constructor(private repo: IReRegistrationTariffRepository) {}

  async execute(
    filter?: { schoolUnitId?: number },
    actor?: ScopedActor
  ): Promise<ReRegistrationTariff[]> {
    const unitId = resolveReadUnitScope(actor, filter?.schoolUnitId);
    return await this.repo.findAll(unitId !== undefined ? { schoolUnitId: unitId } : undefined);
  }
}
