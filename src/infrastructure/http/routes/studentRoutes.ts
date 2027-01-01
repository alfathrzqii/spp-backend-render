import { Router } from "express";
import type { AuthMiddlewares } from "../middlewares/authMiddleware.js";
import { roleMiddleware } from "../middlewares/roleMiddleware.js";
import { validateRequest } from "../middlewares/validateRequest.js";
import {
  createStudentSchema,
  importStudentsSchema,
  studentIdParamSchema,
  updateStudentSchema,
} from "../schemas/studentSchema.js";
import type { StudentController } from "../controllers/StudentController.js";

export function createStudentRoutes(
  studentController: StudentController,
  { authMiddleware }: AuthMiddlewares
): Router {
  const router = Router();

  router.post(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(createStudentSchema),
    studentController.create.bind(studentController)
  );

  router.get(
    "/",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN", "WALI_KELAS"]),
    studentController.getAll.bind(studentController)
  );

  router.put(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(updateStudentSchema),
    studentController.update.bind(studentController)
  );

  router.delete(
    "/:id",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(studentIdParamSchema),
    studentController.delete.bind(studentController)
  );

  router.post(
    "/import",
    authMiddleware,
    roleMiddleware(["SUPER_ADMIN", "UNIT_ADMIN"]),
    validateRequest(importStudentsSchema),
    studentController.import.bind(studentController)
  );

  return router;
}
