export const CATEGORY_DISPLAY_NAME_MIN_LENGTH = 1;
export const CATEGORY_DISPLAY_NAME_MAX_LENGTH = 255;
export const CATEGORY_DESCRIPTION_MAX_LENGTH = 1000;
export const CATEGORY_COLOR_TOKEN_MAX_LENGTH = 30;
export const CATEGORY_ICON_KEY_MAX_LENGTH = 50;
export const CATEGORY_SORT_ORDER_MIN = 0;
/** Maior valor da coluna PostgreSQL `integer` (`categories.sort_order`). */
export const CATEGORY_SORT_ORDER_MAX = 2_147_483_647;
export const CATEGORY_NAME_REGEX = /^[a-z]+(-[a-z]+)*$/;
export const CATEGORY_LIST_DEFAULT_PAGE = 1;
export const CATEGORY_LIST_DEFAULT_LIMIT = 20;
export const CATEGORY_LIST_MAX_LIMIT = 100;
/** Limite superior de `page`: com `limit` máximo de 100, o `OFFSET` fica em no máximo 999.900, longe do overflow de `bigint`. */
export const CATEGORY_LIST_MAX_PAGE = 10_000;
export const CATEGORY_SEARCH_MAX_LENGTH = 100;
