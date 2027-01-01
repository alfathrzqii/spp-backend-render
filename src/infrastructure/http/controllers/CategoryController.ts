import type { Request, Response, NextFunction } from "express";
import type { CreateCategoryUseCase } from "../../../application/use-cases/CreateCategoryUseCase.js";
import type { GetCategoriesUseCase } from "../../../application/use-cases/GetCategoriesUseCase.js";
import type { UpdateCategoryUseCase } from "../../../application/use-cases/UpdateCategoryUseCase.js";
import type { DeleteCategoryUseCase } from "../../../application/use-cases/DeleteCategoryUseCase.js";

export class CategoryController {
  constructor(
    private createCategoryUseCase: CreateCategoryUseCase,
    private getCategoriesUseCase: GetCategoriesUseCase,
    private updateCategoryUseCase: UpdateCategoryUseCase,
    private deleteCategoryUseCase: DeleteCategoryUseCase
  ) {}

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      const { name, type, schoolUnitId } = req.body;

      const result = await this.createCategoryUseCase.execute({
        name,
        type,
        schoolUnitId: schoolUnitId || null,
        actor: user,
      });

      res.status(201).json({
        success: true,
        message: "Kategori keuangan berhasil ditambahkan",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.getCategoriesUseCase.execute(undefined, req.user);

      res.status(200).json({
        success: true,
        message: "Daftar kategori keuangan berhasil diambil",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const user = req.user!;
      const categoryId = Number(id);

      const { name, type } = req.body;
      const result = await this.updateCategoryUseCase.execute(
        categoryId,
        {
          name,
          type,
        },
        user
      );

      res.status(200).json({
        success: true,
        message: "Kategori keuangan berhasil diperbarui",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const user = req.user!;
      const categoryId = Number(id);

      await this.deleteCategoryUseCase.execute(categoryId, user);

      res.status(200).json({
        success: true,
        message: "Kategori keuangan berhasil dihapus",
      });
    } catch (error) {
      next(error);
    }
  }
}
