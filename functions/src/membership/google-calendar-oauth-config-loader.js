const SECRET_VERSION = /^projects\/[A-Za-z0-9.-]+\/secrets\/[A-Za-z0-9_-]+\/versions\/[1-9][0-9]{0,19}$/;
const CLIENT_ID = /^[^\s]{8,256}$/;

function fail(code,message){const error=new Error(message);error.code=code;throw error;}

/**
 * Loads the Calendar OAuth client secret from one explicitly pinned Secret
 * Manager version. Client ID and redirect URI are trusted deployment config;
 * neither is accepted from a callable request. Secret bytes never enter logs
 * or returned error messages.
 */
export function createGoogleCalendarOAuthConfigLoader({secretManager,clientId,redirectUri,clientSecretVersionName}){
 if(!secretManager||typeof secretManager.accessSecretVersion!=="function"||
  typeof clientId!=="string"||!CLIENT_ID.test(clientId)||
  typeof redirectUri!=="string"||
  typeof clientSecretVersionName!=="string"||!SECRET_VERSION.test(clientSecretVersionName))
  throw new TypeError("Pinned Google Calendar OAuth configuration dependencies are required.");
 let parsed;
 try{parsed=new URL(redirectUri);}catch{}
 if(!parsed||parsed.protocol!=="https:"||parsed.username||parsed.password||
  parsed.search||parsed.hash)
  throw new TypeError("Google Calendar OAuth redirect URI must be a fixed HTTPS URL.");
 return Object.freeze({
  async loadProviderOAuthConfig({provider}={}){
   if(provider!=="google_calendar_api")fail("invalid-argument","Unsupported OAuth provider.");
   let response;
   try{[response]=await secretManager.accessSecretVersion({name:clientSecretVersionName});}
   catch{fail("unavailable","Google Calendar OAuth client secret is unavailable.");}
   if(response?.name!==clientSecretVersionName)fail("failed-precondition","Google Calendar OAuth client secret version identity mismatch.");
   const encoded=response?.payload?.data;
   let clientSecret;
   try{
    const bytes=Buffer.isBuffer(encoded)?encoded:Buffer.from(encoded??"");
    if(bytes.length<16||bytes.length>16384)throw new Error("invalid secret length");
    clientSecret=bytes.toString("utf8");
    if(!clientSecret.trim()||clientSecret.includes("\u0000"))throw new Error("invalid secret value");
   }catch{fail("failed-precondition","Google Calendar OAuth client secret is malformed.");}
   return Object.freeze({clientId,clientSecret,redirectUri:parsed.href});
  }
 });
}
