import { m } from '~/paraglide/messages.js'

export const devicesText = (devices: number | null) =>
  devices === null
    ? m.profile_security_devices_checking()
    : devices === 1
      ? m.profile_devices_only_this()
      : m.profile_security_devices_count({ count: devices })
