import type { ICategoryRepository } from "../../domain/repositories/ICategoryRepository.js";
import { Category } from "../../domain/entities/Category.js";
import type { CategoryType } from "../../domain/enums/CategoryType.js";
import { resolveWriteUnitScope, type ScopedActor } from "../../domain/services/UnitScopeHelper.js";

export class CreateCategoryUseCase {
  constructor(private categoryRepository: ICategoryRepository) {}

  async execute(data: {
    name: string;
    type: CategoryType;
    schoolUnitId: number | null;
    actor?: ScopedActor | undefined;
  }): Promise<Category> {
    const scopedUnitId = resolveWriteUnitScope(data.actor, data.schoolUnitId) ?? null;

    return await this.categoryRepository.create({
      name: data.name,
      type: data.type,
      schoolUnitId: scopedUnitId,
    });
  }
}
