export const devicesText = (devices: number | null) =>
  devices === null ? 'Checking…' : devices === 1 ? 'Only this device' : `${devices} devices, including this one`
