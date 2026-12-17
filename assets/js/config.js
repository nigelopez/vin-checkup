/**
 * Everything a non-developer is likely to change lives here:
 * the two monetization destinations and the sample VINs.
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
   * The quick answers and the decoded vehicle are appended to `url` as query
   * parameters named after the quiz's own fields (insured, homeowner,
   * secondVehicle, vehicleYear, vehicleMake, vehicleModel), followed by
   * `params`. The quiz already records landing-page parameters with each lead.
   */
  insuranceQuiz: {
    url: 'https://topratinglist.com/auto-insurance-quiz/',
    params: { utm_source: 'vin-checkup', utm_medium: 'referral', utm_campaign: 'vin-report' },
    sendVehicle: true,
    sendVin: false,
    newTab: true,
  },
};
