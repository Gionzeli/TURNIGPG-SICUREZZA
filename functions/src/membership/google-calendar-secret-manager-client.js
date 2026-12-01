import {SecretManagerServiceClient} from "@google-cloud/secret-manager";

/**
 * Narrow adapter for the Google Calendar credential boundary.
 * Only the five methods required by the Calendar resource mapper, pinned
 * config loader and versioned credential vault are exposed. ADC is resolved
 * by the official Google Cloud client at call time; no key file is accepted.
 */
export function createGoogleCalendarSecretManagerClient({client}={}) {
  const sdkClient=client ?? new SecretManagerServiceClient();
  const methods=["getSecret","createSecret","accessSecretVersion","addSecretVersion","destroySecretVersion"];
  for(const method of methods) {
    if(typeof sdkClient?.[method]!=="function") {
      throw new TypeError("Google Secret Manager SDK client is incomplete.");
    }
  }
  return Object.freeze(Object.fromEntries(methods.map(method=>[
    method,
    args=>sdkClient[method](args)
  ])));
}
