import "server-only";
import { hash, verify, type Options } from "@node-rs/argon2";

const ARGON2_OPTIONS: Options = {
  algorithm: 2,
  memoryCost: 64 * 1024,
  timeCost: 3,
  parallelism: 1,
  outputLen: 32,
};

export function hashPassword(password: string) {
  return hash(password, ARGON2_OPTIONS);
}

export function verifyPassword(passwordHash: string, password: string) {
  return verify(passwordHash, password, ARGON2_OPTIONS);
}

export function validatePassword(password: string) {
  return password.length >= 12 && password.length <= 128;
}
