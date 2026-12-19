import {readFileSync,writeFileSync} from 'node:fs'
const file=new URL('manifest.json',import.meta.url)
const manifest=JSON.parse(readFileSync(file))
const client_id=process.argv[2]
if(!/^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(client_id||''))throw Error('Pass your Google Chrome Extension OAuth client ID, not a secret.')
manifest.oauth2={client_id,scopes:['https://www.googleapis.com/auth/gmail.readonly']}
writeFileSync(file,JSON.stringify(manifest,null,2)+'\n')
console.log('Configured. Reload Still Point in chrome://extensions and connect Gmail in Settings.')
