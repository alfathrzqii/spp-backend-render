import { randomInt } from "node:crypto";
import type { IPasswordGenerator } from "../../application/ports/IPasswordGenerator.js";

// Unambiguous character sets (excluding 0/O, 1/l/I) so school staff & parents can read/type reliably
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghjkmnpqrstuvwxyz";
const DIGITS = "23456789";
const ALL = UPPER + LOWER + DIGITS;

function pick(charset: string): string {
  return charset[randomInt(0, charset.length)]!;
}

export class TemporaryPasswordGenerator implements IPasswordGenerator {
  generateTemporaryPassword(length = 10): string {
    const safeLength = Math.max(8, length);
    const chars: string[] = [
      pick(UPPER),
      pick(UPPER),
      pick(LOWER),
      pick(LOWER),
      pick(DIGITS),
      pick(DIGITS),
    ];

    while (chars.length < safeLength) {
      chars.push(pick(ALL));
    }

    // Fisher-Yates shuffle using CSPRNG
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomInt(0, i + 1);
      const tmp = chars[i]!;
      chars[i] = chars[j]!;
      chars[j] = tmp;
    }

    return chars.join("");
  }
}
