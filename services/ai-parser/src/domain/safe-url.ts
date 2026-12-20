import { LIMITS } from "./limits.js";
import { SAFE_URL_PATTERN } from "@cms-intelligent/shared";

export { SAFE_URL_PATTERN };

export const isSafeUrl = (value: string): boolean =>
    value.length > 0 && value.length <= LIMITS.urlMaxLength && SAFE_URL_PATTERN.test(value);
