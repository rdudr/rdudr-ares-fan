# Fan Flow

Fans and blowers: duct traverse, flow, pressure rise, air power and fan efficiency, thermal image

AR Energy Services field app. Signs in with the ARES login and keeps its data, photos and
company details in the ARES Console (ops.arenergyservices.in). Works offline and syncs when back
online.

- Web: https://ops.arenergyservices.in/field/fan/ (deployed by `.github/workflows/deploy-web.yml` on every push to main)
- Android: `npm run android:apk` (signed with the AR key; see ares-ops/docs/AR_APP_GUIDE.md)
- Checks: `npm test` (lib/fan-calc.ts against worked numbers)

Method: BEE "Energy Efficiency in Electrical Utilities", chapter 5 (Fans and Blowers). Records use
the app code `blower` and stable field names (lib/store.ts), so Report Studio and the
Console overview read them the same way.
