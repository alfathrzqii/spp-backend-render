import type { IActivityLogRepository } from "../../domain/repositories/IActivityLogRepository.js";

export interface GetActivityLogsDTO {
  search?: string | undefined;
  action?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}

const MAX_ACTIVITY_LOG_LIMIT = 100;

export class GetActivityLogsUseCase {
  constructor(private activityLogRepository: IActivityLogRepository) {}

  async execute(dto: GetActivityLogsDTO) {
    const limitVal = dto.limit ?? 50;
    const pageVal = dto.page ?? 1;

    const take =
      Number.isFinite(limitVal) && limitVal > 0
        ? Math.min(MAX_ACTIVITY_LOG_LIMIT, Math.floor(limitVal))
        : 50;
    const page = Number.isFinite(pageVal) && pageVal > 0 ? Math.floor(pageVal) : 1;
    const skip = (page - 1) * take;

    const { logs, total } = await this.activityLogRepository.findManyWithCount({
      action: dto.action,
      search: dto.search,
      take,
      skip,
    });

    return {
      logs,
      pagination: {
        total,
        limit: take,
        page: Number(page),
        totalPages: Math.ceil(total / take),
      },
    };
  }
}
