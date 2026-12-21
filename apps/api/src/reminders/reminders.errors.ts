import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { REMINDER_TEXTS as T } from "./reminders.texts";

export const ReminderErrors = {
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
};
