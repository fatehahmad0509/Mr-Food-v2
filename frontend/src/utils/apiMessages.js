/**
 * The backend always returns fixed English messages (in the `detail` / `message`
 * fields). This file recognises those messages and translates them into the
 * language selected by the user. If no match is found, the original English
 * message is shown as-is (safe fallback, the app never crashes).
 */

// ── Exact-match messages without variables ─────────────────────────────
const STATIC_MAP = {
  "Admin user can't be banned.": 'api.errors.adminCantBeBanned',
  "Admin user can't be deleted.": 'api.errors.adminCantBeDeleted',
  "Admin users can't use this feature.": 'api.errors.adminCantUseFeature',
  "Admin users can't use this feature..": 'api.errors.adminCantUseFeature',
  'An error has occured, please try again.': 'api.errors.generic',
  'An error has occured, please try': 'api.errors.generic',
  'Expired or invalid token.': 'api.errors.invalidToken',
  'Too many failed attempts. Please request a new code.': 'api.errors.otpAttemptsExceeded',
  'Too many codes requested. Please try again later.': 'api.errors.otpRequestLimit',
  'Incorrect password.': 'api.errors.incorrectPassword',
  'Incorrect username or password.': 'api.errors.incorrectCredentials',
  'Invalid or expired code.': 'api.errors.invalidOtp',
  'Invalid request.': 'api.errors.invalidRequest',
  'Request body is too large.': 'caloriePhoto.fileTooLarge',
  'No food detected in the image. Please upload a clear food photo.': 'api.errors.noFoodDetected',
  'No registered email address found.': 'api.errors.noEmailFound',
  'No suitable meal record found.': 'api.errors.noMealFound',
  'Promo code not found.': 'api.errors.promoNotFound',
  'Promo code cannot be empty.': 'api.errors.promoEmpty',
  'Promo code must be at most 10 characters long.': 'api.errors.promoTooLong',
  'Please enter a valid email address.': 'api.errors.invalidEmail',
  'Email address must be at most 50 characters long.': 'api.errors.emailTooLong',
  'Session not found. Please log in.': 'api.errors.sessionNotFoundLogin',
  'Session not found.': 'api.errors.sessionNotFound',
  'The current password is incorrect.': 'api.errors.currentPasswordIncorrect',
  'The session has expired or is invalid. Please log in again.': 'api.errors.sessionExpired',
  'This code already exists.': 'api.errors.codeExists',
  'This email address is already registered.': 'api.errors.emailTaken',
  'To change your email address, you must have an existing email address.': 'api.errors.needExistingEmail',
  'User not found.': 'api.errors.userNotFound',
  'Username is already taken.': 'api.errors.usernameTaken',
  "You can't ban yourself.": 'api.errors.cantBanSelf',
  "You can't delete your own account.": 'api.errors.cantDeleteSelf',
  "You can't change your own role.": 'api.errors.cantChangeOwnRole',
  "Admin user's role can't be changed.": 'api.errors.adminRoleCantChange',
  'You do not have permission for this action.': 'api.errors.noPermission',
  'You must have a registered email address to change your password.': 'api.errors.needEmailForPassword',
  'Your account has been blocked. Please contact the support team.': 'api.errors.accountBanned',
  'Your email address has not been verified.': 'api.errors.emailNotVerified',
  "Your email address hasn't been verified. Please check your email.": 'api.errors.emailNotVerifiedCheck',

  'Password updated succesfully.': 'api.success.passwordUpdated',
  'Password updated successfully.': 'api.success.passwordUpdated',
  'Password updated successfully. Please log in.': 'api.success.passwordUpdatedLogin',
  'Session terminated.': 'api.success.sessionTerminated',
  'The code has been sent.': 'api.success.codeSent',
  'The link has been sent.': 'api.success.linkSent',
  'This account is already verified.': 'api.success.alreadyVerified',
  'Your account has been permanently deleted.': 'api.success.accountDeleted',
  'Your email address has been successfully updated.': 'api.success.emailUpdated',

  'Invalid promo code.': 'api.promo.invalid',
  'This code has expired.': 'api.promo.expired',
  'You have already used this code.': 'api.promo.alreadyUsed',
  'Congratulations! Your daily limits has been reset!': 'api.promo.limitsReset',
  'Congratulations! Your daily limits have been reset!': 'api.promo.limitsReset',
  'The reward type for this code is undefined.': 'api.promo.undefinedReward',
}

// ── Messages containing variables such as numbers or usernames (regex) ──
const DYNAMIC_PATTERNS = [
  {
    re: /^You have reached your daily ChefBot message limit \((\d+)\), try again tomorrow\.$/,
    key: 'api.errors.chefbotLimit',
    vars: (m) => ({ count: m[1] }),
  },
  {
    re: /^You have reached your daily food suggest limit \((\d+)\), try again tomorrow\.$/,
    key: 'api.errors.foodSuggestLimit',
    vars: (m) => ({ count: m[1] }),
  },
  {
    re: /^You have reached your daily recipe generating limit \((\d+)\), try again tomorrow\.$/,
    key: 'api.errors.recipeLimit',
    vars: (m) => ({ count: m[1] }),
  },
  {
    // The backend sends "(N). With ..." (with a space); \s* also accepts it without one
    re: /^You have reached your daily calorie analyze limit \((\d+)\)\.\s*With your Plus membership, you can perform 10 analyses\.$/,
    key: 'api.errors.caloriePhotoLimitPlus',
    vars: (m) => ({ count: m[1] }),
  },
  {
    re: /^You have reached your daily calorie analyze limit \((\d+)\)\.\s*Upgrade to a Plus membership to perform 10 analyses\.$/,
    key: 'api.errors.caloriePhotoLimitFree',
    vars: (m) => ({ count: m[1] }),
  },
  {
    re: /^Congratulations! You won (\d+) XP!$/,
    key: 'api.promo.wonXp',
    vars: (m) => ({ xp: m[1] }),
  },
  {
    re: /^'(.+)' ban has been removed\.$/,
    key: 'api.admin.banRemoved',
    vars: (m) => ({ username: m[1] }),
  },
  {
    re: /^'(.+)' blocked and all of their sessions has been terminated\.$/,
    key: 'api.admin.userBlocked',
    vars: (m) => ({ username: m[1] }),
  },
  {
    re: /^'(.+)' blocked and all of their sessions have been terminated\.$/,
    key: 'api.admin.userBlocked',
    vars: (m) => ({ username: m[1] }),
  },
  {
    re: /^Promo code '(.+)' deleted\.$/,
    key: 'api.admin.promoDeleted',
    vars: (m) => ({ code: m[1] }),
  },
  {
    re: /^User '(.+)' deleted\.$/,
    key: 'api.admin.userDeleted',
    vars: (m) => ({ username: m[1] }),
  },
]

/**
 * Translates an English backend message into the user's language.
 *
 * @param {string|Array|any} message - the backend `detail` or `message` field.
 *   FastAPI can return an array of error objects for 422 Unprocessable Entity.
 *   This function handles that case gracefully so the app never crashes.
 * @param {function} t - the t() function from react-i18next
 * @returns {string} translated text, or the original message if there is no match
 */
export function translateApiMessage(message, t) {
  if (!message) return message

  // FastAPI 422 responses send `detail` as an array of error objects.
  // Extract the first human-readable message from the array.
  if (Array.isArray(message)) {
    const first = message[0]
    const raw = (first && (first.msg || first.message)) || t('common.error')
    // Pydantic v2 prefixes field_validator errors with "Value error, " — strip it,
    // then translate it like any other message (falls back to the English text).
    return translateApiMessage(String(raw).replace(/^Value error,\s*/i, ''), t)
  }

  // Guard: if detail is an object (unexpected shape) fall back gracefully.
  if (typeof message !== 'string') return t('common.error')

  const staticKey = STATIC_MAP[message]
  if (staticKey) return t(staticKey)

  for (const pattern of DYNAMIC_PATTERNS) {
    const match = message.match(pattern.re)
    if (match) return t(pattern.key, pattern.vars(match))
  }

  // No match found: show the backend's English message as-is.
  // (the app does not crash, only that single message stays untranslated)
  return message
}
