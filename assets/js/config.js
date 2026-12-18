/**
 * Everything a non-developer is likely to change lives here: the sample VINs,
 * the plate-search relay address and the two monetization destinations.
 */
export const CONFIG = {
  brand: 'VIN Checkup',

  /** Shown as one-tap examples under the search box. */
  sampleVins: [
    { vin: '5YJ3E1EA2KF317000', label: '2019 Tesla Model 3' },
    { vin: '2HKRW2H87KH600001', label: '2019 Honda CR-V' },
    { vin: '1FTFW1ET9DFC10312', label: '2013 Ford F-150' },
  ],

  /**
   * SEARCH BY LICENSE PLATE (optional second tab on the search box).
   * A plate and its state are turned into a VIN by a paid provider (CarAPI.dev),
   * then the normal free VIN check runs. The provider's key must stay on a server,
   * so the page talks to a small relay you host: see plate-api/README.md in the
   * source repository. NEVER put the provider key in this file.
   *
   *   endpoint     full address of the hosted relay, e.g. 'https://plates.example.com/plate'.
   *                Leave empty to switch the feature off: the tab is then not shown.
   *   devEndpoint  used only when the site runs on localhost, where `npm start`
   *                serves the relay itself.
   */
  plateLookup: {
    endpoint: 'https://vin-plate-api.secured-services.workers.dev/plate',
    devEndpoint: 'api/plate',
  },

  /**
   * SLOT 1 — paid history report (affiliate).
   * Leave `url` empty until a partner is signed: the button then opens a
   * "coming soon" dialog that points to the free NICB and NHTSA checks.
   * Once set, the button links straight out. Placeholders you can use:
   *   {vin} {year} {make} {model}
   * e.g. 'https://partner.example/report?vin={vin}&aff=YOUR_ID'
   */
  historyReport: {
    url: '',
    label: 'Get the full history report',
    disclosure: 'Paid report from a third-party provider. We may earn a commission if you buy through this link.',
  },

  /**
   * SLOT 2 — auto insurance comparison quiz (main upsell).
   * The quiz runs on this page (assets/js/quote.js). Year, make and model come
   * from the decoded VIN and are not asked again. When the visitor confirms, each
   * offer below is shown with its link filled in from their answers.
   *
   * `urlTemplate` placeholders are the form's answer keys:
   *   {zipcode} {email} {firstname} {lastname} {address} {city} {state} {phone}
   *   {dobMonth} {dobDay} {dobYear} {gender} {insured} {currentInsurer} {homeowner}
   *   {incidents} {married} {vehicles} {military} {secondVehicle}
   *   {vehicleYear} {vehicleMake} {vehicleModel} {vin}
   * plus {clkid} (the visitor's click ID: the `clkid` they landed with, else a
   * fresh one) and any other parameter of the landing URL, e.g. {utm_source}.
   * The first enabled offer is the top match.
   */
  insuranceQuiz: {
    offers: [
      {
        id: 'smarterauto',
        name: 'SmarterAuto',
        logoUrl: 'assets/img/offers/smarterauto.webp',
        blurb: 'Compare quotes from 90+ insurance partners for free, in as little as 2 minutes.',
        ctaLabel: 'See my rates',
        urlTemplate: 'https://www.yrxtrk.com/aff_c?offer_id=22199&aff_id=2454&aff_click_id={clkid}&email={email}&firstname={firstname}&lastname={lastname}&address={address}&dds_city={city}&state={state}&zipcode={zipcode}&dobmonth={dobMonth}&dobday={dobDay}&dobyear={dobYear}&gender={gender}&phone={phone}',
        enabled: true,
      },
    ],
    /** Shown above the final button. {brand} is replaced with the site name above. */
    consentText: 'By clicking the button I agree to be contacted by {brand} and its insurance partners at the email and phone number provided, including by automated calls or texts, about auto insurance offers. Consent is not a condition of purchase.',
  },
};
