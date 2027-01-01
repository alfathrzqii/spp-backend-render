import type { ICategoryRepository } from "../../domain/repositories/ICategoryRepository.js";
import { Category } from "../../domain/entities/Category.js";
import { resolveReadUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export class GetCategoriesUseCase {
  constructor(private categoryRepository: ICategoryRepository) {}

  async execute(
    filter?: { schoolUnitIds: (number | null)[] },
    actor?: ScopedActor
  ): Promise<Category[]> {
    let effectiveFilter = filter;
    if (actor?.role === "UNIT_ADMIN") {
      const unitId = resolveReadUnitScope(actor);
      effectiveFilter = { schoolUnitIds: [null, unitId!] };
    }
    return await this.categoryRepository.findAll(effectiveFilter);
  }
}
