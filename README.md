# Big M Sales Tracker

Big M Sales Tracker är en dashboard för Big M Productions. Den visar biljettförsäljning och omsättning från Tickster och kan komplettera dem med kampanjkostnader från Meta.

## Kom igång med ditt AI-verktyg

Öppna projektmappen i verktyget så att det kan läsa filerna och köra terminalkommandon. Kontrollera att det ser `README.md` och `package.json` i samma mapp. Klistra sedan in detta i chatten:

> Läs README.md och hjälp mig att starta Big M Sales Tracker lokalt. Kontrollera Node.js, installera projektets beroenden och skapa .env från .env.example om filen saknas. Starta appen och visa hur jag öppnar dashboarden i utvecklingsläge. Jag skriver in hemligheter själv i .env och lägger till min Tickster-nyckel i dashboarden. När jag har gjort det, hjälp mig verifiera att mina försäljningsdata visas.

## 1. Installera och starta

Installera [Node.js 24 LTS](https://nodejs.org/en/download) med npm. Öppna en terminal i projektmappen och kör:

```sh
node --version
npm --version
npm ci
```

Kopiera `.env.example` till `.env` om filen saknas. Behåll en befintlig `.env` och kontrollera den mot tabellen nedan.

- Windows (PowerShell) — `Copy-Item .env.example .env`
- macOS eller Linux — `cp .env.example .env`

Starta appen med `npm run dev` och låt terminalen vara öppen. Kommandot startar både React/Vite och Express. Öppna [http://localhost:5173](http://localhost:5173) och välj **Fortsätt i utvecklingsläge** för att öppna dashboarden direkt. Du kan köra detta utan Google-uppgifter och utan en `.env` för det första testet. Backend körs på port `3001`. Stoppa appen med `Ctrl+C`.

Utvecklarinloggningen är tillgänglig på `localhost` när du startar med `npm run dev` och `NODE_ENV` är `development` eller saknas.

## 2. Ställ in Google-inloggning vid behov

1. Öppna [Google Cloud Console](https://console.cloud.google.com/) och välj ett projekt som du har rätt att hantera. Ställ in appens namn och målgrupp under **Google Auth Platform**. Om du använder en extern app i testläge och Google kräver en testanvändare, lägg till det Google-konto som ska logga in.
2. Skapa en OAuth-klient under **Clients** med typen **Web application**. Lägg till exakt `http://localhost:5173/auth/google/callback` under **Authorized redirect URIs**. [Googles guide för OAuth-klienter](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred)
3. Fyll i värdena i den lokala `.env`-filen enligt tabellen. Du kan generera ett sessionslösenord lokalt med `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Klistra in det genererade värdet i `.env`.

| Fält i `.env` | Värde |
| --- | --- |
| `GOOGLE_CLIENT_ID` | OAuth-klientens **Client ID** från Google. |
| `GOOGLE_CLIENT_SECRET` | OAuth-klientens **Client secret** från Google. |
| `ALLOWED_ADMIN_EMAILS` | E-postadressen för ditt Google-konto. Använd kommatecken mellan flera adresser. |
| `SESSION_SECRET` | En lång, slumpmässig sträng som används för att signera sessionscookien. |
| `BASE_URL` | `http://localhost:5173` |
| `NODE_ENV` | `development` |
| `PORT` | `3001` |
| `META_TOKEN` | Valfritt. Lämna tomt tills du vill ansluta Meta. |

4. Starta om med `npm run dev` efter ändringar i `.env`. Öppna [http://localhost:5173](http://localhost:5173) och välj **Logga in med Google**. Välj ett konto som finns i `ALLOWED_ADMIN_EMAILS`. Använd samma adress med `localhost` genom hela flödet.

Skriv in hemligheter i din lokala `.env` och håll filen utanför Git, delade projektarkiv och AI-chatten.

## 3. Anslut Tickster och Meta

**Tickster.** Ha en SalesTracker-nyckel för de evenemang du har åtkomst till redo. Efter inloggningen klistrar du in den i **Ny Tickster-nyckel** och klickar på **Lägg till**. Upprepa för fler nycklar. Klicka på en nyckel för att filtrera eller på **Alla** för att se samtliga sparade evenemang. Dashboarden sparar nyckellistan i webbläsaren. I en ny webbläsare eller profil lägger du till nycklarna igen.

Kontrollera att evenemangsnamn, antal sålda biljetter och omsättning stämmer mot Tickster. På en tom installation och vid synkfel kan dashboarden visa exempeldata. Om du ser exempeldata efter att du lagt till nyckeln, följ felsökningen nedan.

**Meta.** För annonskostnader behöver du en giltig access token med `ads_read` och åtkomst till Big M Productions annonskonto. Sätt `META_TOKEN` i `.env` och starta om. Dashboarden har ett förvalt annonskonto och kampanjkopplingar för Big M. Om du använder ett annat annonskonto behöver du uppdatera `META_AD_ACCOUNT_ID`, `META_CAMPAIGN_ID` och berörda poster i `EVENT_CAMPAIGN_OVERRIDES` i `src/App.jsx` samt standardkontot i Meta-routen i `server.js`. [Metas guide till Insights API](https://developers.facebook.com/docs/marketing-api/insights/)

## Lokal data och överlämning

- SQLite skapar `data/bigmsales.db` vid första start om filen saknas. Den innehåller synkade evenemang, försäljningshistorik och Tickster-nycklar. För en ren start räcker projektfilerna inklusive `.env.example` och `package-lock.json`. `node_modules` installeras med `npm ci` och `dist` byggs vid behov.
- Om tidigare försäljningshistorik ska följa med, stoppa appen och kopiera databasfilen till samma sökväg i den nya projektmappen. Överför den via en privat kanal till mottagaren som har åtkomst till datan. Samma fil kan säkerhetskopieras när appen är stoppad.
- `npm run lint` kontrollerar koden och `npm run build` bygger frontend till `dist/`. Använd `npm run dev` för att köra hela appen lokalt med API och inloggning.

## Felsökning

| Symtom | Kontrollera |
| --- | --- |
| PowerShell blockerar `npm.ps1` | Använd `npm.cmd ci` och `npm.cmd run dev`. |
| En port är upptagen | Stoppa den tidigare projektprocessen eller frigör port `5173` respektive `3001`. De lokala inställningarna i guiden förutsätter båda portarna. |
| Utvecklingsknappen saknas | Starta om med `npm run dev`, använd `http://localhost:5173` och kontrollera att `NODE_ENV` är `development` eller saknas. |
| Inloggningen säger att Google OAuth saknas | Kontrollera värdena i `.env` i projektmappen och starta om appen. |
| Google visar `redirect_uri_mismatch` | Matcha den registrerade URI:n exakt mot `http://localhost:5173/auth/google/callback` och kontrollera `BASE_URL`. |
| Kontot nekas | Kontrollera vald e-postadress, `ALLOWED_ADMIN_EMAILS` och målgrupp eller testanvändare i Google Cloud. |
| Exempelevenemang efter synk | Kontrollera Tickster-nycklarna och att evenemangen är tillgängliga i SalesTracker. I webbläsarens nätverksflik kan du kontrollera om `POST /api/events/sync` lyckas och om `GET /api/events` returnerar dina evenemang. |
| Meta visar noll | Kontrollera token, `ads_read`, annonskontot och kampanjkopplingen. Se om `GET /api/meta` returnerar kampanjdata eller ett fel i webbläsarens nätverksflik. |
