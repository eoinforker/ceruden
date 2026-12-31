/** Managed launches alone enable idle exit and name the activation fence that keeps updates/rollbacks alive.
 * Dependency-free so the cerudend launcher can read it. */
export const CERUDEND_MANAGED_ACTIVATION_ROOT_ENV = 'CERUDEN_CERUDEND_MANAGED_ACTIVATION_ROOT'

/** Host login env naming a machine's own managed-server data on a shared home; clones copy /etc/machine-id. */
export const CERUDEN_MACHINE_NAME_ENV = 'CERUDEN_MACHINE_NAME'
