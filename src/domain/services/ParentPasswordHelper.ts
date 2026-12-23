export const DEFAULT_PARENT_PASSWORD = "parent123";

/**
 * Mengonversi tanggal lahir siswa menjadi password default akun wali (format DDMMYYYY).
 * Jika tanggal lahir kosong atau tidak valid, fallback ke DEFAULT_PARENT_PASSWORD ("parent123").
 */
export function formatBirthDateToDefaultPassword(birthDate?: string | null): string {
  if (!birthDate) {
    return DEFAULT_PARENT_PASSWORD;
  }

  const clean = birthDate.trim();
  if (!clean) {
    return DEFAULT_PARENT_PASSWORD;
  }

  if (clean.includes("-")) {
    const parts = clean.split("-").map((p) => p.trim());
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      if (parts[0].length === 4) {
        // YYYY-MM-DD -> DDMMYYYY
        return `${parts[2].padStart(2, "0")}${parts[1].padStart(2, "0")}${parts[0]}`;
      }
      if (parts[2].length === 4) {
        // DD-MM-YYYY -> DDMMYYYY
        return `${parts[0].padStart(2, "0")}${parts[1].padStart(2, "0")}${parts[2]}`;
      }
    }
  }

  if (clean.includes("/")) {
    const parts = clean.split("/").map((p) => p.trim());
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      if (parts[2].length === 4) {
        // DD/MM/YYYY -> DDMMYYYY
        return `${parts[0].padStart(2, "0")}${parts[1].padStart(2, "0")}${parts[2]}`;
      }
      if (parts[0].length === 4) {
        // YYYY/MM/DD -> DDMMYYYY
        return `${parts[2].padStart(2, "0")}${parts[1].padStart(2, "0")}${parts[0]}`;
      }
    }
  }

  const digitsOnly = clean.replace(/[^0-9]/g, "");
  return digitsOnly || DEFAULT_PARENT_PASSWORD;
}
