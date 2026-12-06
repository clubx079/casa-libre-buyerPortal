// Development units (properties rows made by Developer Packages: origin 'developer', with a project_id)
// never show in the ordinary listings, map pins, home or app feeds. They are reached only through the
// "Developments" type (the project cards + project pages). Owner 2026-12-06: no "New Development" tag on
// ordinary listings, no unit page -> "View development" -> project page detour.
// `origin` exists in every country DB (unlike project_id), so this filter is safe everywhere.
export const NOT_DEV_UNIT = 'or=(origin.is.null,origin.neq.developer)';
export const isDevUnit = (r) => r?.origin === 'developer';
