const SECRET_FILE_NAMES =
  /^(?:\.env(?:\..*)?|\.npmrc|\.netrc|\.pgpass|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|credentials(?:\.json)?)$/i
const SECRET_FILE_EXTENSIONS = /\.(?:pem|key|p12|pfx|keystore|jks)$/i

/** Files whose text must never be sent to a model, whatever Git says. */
export function isSecretFilePath(filePath: string): boolean {
  const name = filePath.split(/[\\/]/).pop() ?? ''
  return SECRET_FILE_NAMES.test(name) || SECRET_FILE_EXTENSIONS.test(name)
}
