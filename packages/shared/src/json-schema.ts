export const JSON_SCHEMA_DIALECT = "https://json-schema.org/draft/2020-12/schema" as const;
export const CMS_FIELD_KEYWORD = "x-cms-field" as const;
export const CMS_SECTION_KEYWORD = "x-cms-section" as const;

const URL_CHARACTER = String.raw`[^\s\x00-\x1f\x7f\\]`;

/** URL predicate emitted by AiParserService and reused when persisted content is validated. */
export const SAFE_URL_PATTERN = new RegExp(
    String.raw`^(?:(?:https?:\/\/|mailto:|tel:)${URL_CHARACTER}+|#${URL_CHARACTER}*|\/(?![\/\\])${URL_CHARACTER}*|(?![A-Za-z][A-Za-z0-9+.\-]*:)[^\s\x00-\x1f\x7f\\\/#]${URL_CHARACTER}*)$`,
    "u",
);

/** Image sources may be HTTP(S) or relative URLs, never mail/tel links or fragments. */
export const SAFE_IMAGE_URL_PATTERN = new RegExp(
    String.raw`^(?:https?:\/\/${URL_CHARACTER}+|\/(?![\/\\])${URL_CHARACTER}*|(?![A-Za-z][A-Za-z0-9+.\-]*:)[^\s\x00-\x1f\x7f\\\/#]${URL_CHARACTER}*)$`,
    "u",
);
