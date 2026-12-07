/**
 * Organization account-level error keys. Use as exception messages on the
 * backend and as next-intl keys on the frontend.
 */
export enum OrganizationErrors {
  /** Org account is still awaiting platform-admin approval; content creation is blocked. */
  ACCOUNT_PENDING_APPROVAL = 'accountPendingApproval',
  /** Org account was rejected by the platform admin. */
  ACCOUNT_REJECTED = 'accountRejected',
  /** Approval requires the org email to be verified first. */
  EMAIL_MUST_BE_VERIFIED_FIRST = 'emailMustBeVerifiedFirst',
  /** Approval requires submitted identity documents. */
  IDENTITY_MUST_BE_SUBMITTED_FIRST = 'identityMustBeSubmittedFirst',
  /** Custom domain format is invalid. */
  INVALID_CUSTOM_DOMAIN = 'invalidCustomDomain',
  /** Custom domain is reserved by the platform. */
  CUSTOM_DOMAIN_RESERVED = 'customDomainReserved',
  /** Custom domain is already claimed by another organization. */
  CUSTOM_DOMAIN_ALREADY_IN_USE = 'customDomainAlreadyInUse',
  /** Custom domain DNS verification failed. */
  CUSTOM_DOMAIN_VERIFICATION_FAILED = 'customDomainVerificationFailed',
  /** No custom domain is configured on this organization. */
  CUSTOM_DOMAIN_NOT_CONFIGURED = 'customDomainNotConfigured',
  CUSTOM_DOMAIN_LIMIT_REACHED = 'customDomainLimitReached',
}

export enum OrganizationSuccessMessages {
  ACCOUNT_APPROVED = 'accountApproved',
  ACCOUNT_REJECTED_SUCCESS = 'accountRejectedSuccess',
}
