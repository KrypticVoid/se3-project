import * as messages from '~/paraglide/messages.js'

export const devicesText = (devices: number | null) =>
  devices === null
    ? messages.profile_security_devices_checking()
    : devices === 1
      ? messages.profile_devices_only_this()
      : messages.profile_security_devices_count({ count: devices })
