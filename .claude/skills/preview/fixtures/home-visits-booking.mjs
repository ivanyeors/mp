// `--scenario home-visits-booking`: home visits are on and postal sector 62 is
// left out, so /appointments?type=customisation&visit=home shows the home form
// (560123 is an address we visit, 620123 is not). Times and the booking itself
// need Google Calendar, which the preview has not: a shoot script answers
// /api/appointments/slots and /api/appointments/book itself.

export default function homeVisitsBooking({ scenario } = {}) {
  if (scenario !== "home-visits-booking") return { tables: {} };
  return {
    tables: {
      site_settings: [
        { key: "appointments_home_visits_enabled", value: "true" },
        { key: "appointments_home_visit_excluded_sectors", value: "62" },
      ],
    },
  };
}
