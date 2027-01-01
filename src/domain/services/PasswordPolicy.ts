import { BadRequestError } from "../errors/AppError.js";

export const MIN_NEW_PASSWORD_LENGTH = 8;
export const MAX_NEW_PASSWORD_LENGTH = 128;

export function validateNewPassword(password: string): void {
  if (password.length < MIN_NEW_PASSWORD_LENGTH) {
    throw new BadRequestError(
      `Kata sandi baru minimal ${MIN_NEW_PASSWORD_LENGTH} karakter`
    );
  }
  if (password.length > MAX_NEW_PASSWORD_LENGTH) {
    throw new BadRequestError(
      `Kata sandi baru maksimal ${MAX_NEW_PASSWORD_LENGTH} karakter`
    );
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new BadRequestError(
      "Kata sandi baru wajib mengandung kombinasi huruf dan angka"
    );
  }
}
