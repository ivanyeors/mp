import type { PageGuide } from "../types";

const APPOINTMENTS = { label: "Appointments", href: "/settings/appointments" };
const NEEDS_EDIT = "You need Appointments: make changes.";

const NO_CALENDAR = ["/api/settings/appointments/events", "Failed to load resource", "GOOGLE_OAUTH"];

export const APPOINTMENTS_PAGE_GUIDE: PageGuide = {
  slug: "appointments",
  href: "/settings/appointments",
  area: "Admin Panel",
  title: "Appointments",
  summary:
    "The booking calendar. It shows the appointments from Google Calendar and lets you set the hours customers can book, block time, and choose which locations take bookings.",
  updated: "23 December 2026",
  tasks: [
    {
      id: "see-appointment",
      title: "See who is booked",
      summary: "Find an appointment on the calendar and read the guest's details.",
      steps: [
        { text: "Open Appointments. The calendar opens in Week view.", go: APPOINTMENTS },
        { text: "Press Day, Week or Month to change the view. Use the arrows and Today to move through the dates." },
        { text: "Press an appointment. A panel opens with the Guest, Phone, When, Type, Party size, Status and Location." },
        { text: "Appointments come from Google Calendar and are read-only here. Open Legend & tips to see what each colour and icon means." },
      ],
    },
    {
      id: "block-time",
      title: "Block time so nobody can book it",
      summary: "Close part of a day, for example for a meeting or a break.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Appointments and stay in the Week or Day view.", go: APPOINTMENTS },
        { text: "Drag over the time you want to block. A bar appears with the time you picked." },
        { text: "Press Block time. The block is added here and in Google Calendar." },
        { text: "To undo it, press the block on the calendar and then Remove block." },
        { text: "You cannot pick time on a closed day. Open the day first." },
      ],
    },
    {
      id: "set-hours",
      title: "Change the hours customers can book",
      summary: "Set the weekly opening hours, how long an appointment lasts and how many people fit in one time slot.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Appointments and press the gear button, Appointment settings.", go: APPOINTMENTS },
        {
          text: "Press the Availability tab.",
          shot: {
            id: "appointments-set-hours",
            path: "/settings/appointments",
            alt: "The Availability tab of Appointment settings, with the weekly hours for each day, the appointment length and the people per time slot.",
            clicks: ["Appointment settings", "Availability"],
            crop: "dialog",
            tolerate: NO_CALENDAR,
          },
        },
        { text: "Under Weekly hours (SGT), switch each day on or off and set its start and end times." },
        { text: "Press Add window to give a day a second set of hours, such as after a lunch break. Copy to open days gives the other open days the same hours." },
        { text: "Set Appointment length (minutes) and People per time slot." },
        { text: "Press Save." },
        { text: "For a quick change, drag over the hours on one day of the calendar. The bar then offers a button that starts with Set and names the weekday. Press it and that weekday keeps those hours every week." },
      ],
    },
    {
      id: "open-close-day",
      title: "Open or close a day of the week",
      summary: "Stop or start taking bookings on one weekday.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Appointments.", go: APPOINTMENTS },
        { text: "Under Bookable days, press the day. A green day is open. A crossed-out day is closed." },
        { text: "You can also press the heading of a day in the calendar." },
        { text: "A day you open starts with the hours of another open day. Change them in Appointment settings if you need to." },
      ],
    },
    {
      id: "pause-location",
      title: "Pause bookings at a location",
      summary: "Choose which studios and partner locations customers can book.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Appointments.", go: APPOINTMENTS },
        {
          text: "Press Appointment settings, or the Locations figure in the strip at the top. The Locations tab opens first.",
          shot: {
            id: "appointments-pause-location",
            path: "/settings/appointments",
            alt: "The Locations tab of Appointment settings, with a switch beside each location.",
            clicks: ["Appointment settings"],
            crop: "dialog",
            tolerate: NO_CALENDAR,
          },
        },
        { text: "Switch a location off to pause its bookings, or on to take them again." },
        { text: "The switch applies at once. You do not need to press Save." },
      ],
    },
    {
      id: "record-readjustment",
      title: "Record or cancel a re-adjustment visit",
      summary: "Mark a re-adjustment appointment as attended, as a no-show, or cancel it.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Appointments and press the re-adjustment appointment.", go: APPOINTMENTS },
        { text: "Find Re-adjustment in the panel. It shows the status, the product, the order and whether a fee is due at the visit." },
        { text: "Press Mark attended when the customer came, or No-show when they did not." },
        { text: "To cancel, press Cancel booking and confirm. Google Calendar tells the customer." },
        { text: "A no-show still uses up a complimentary visit. Cancel instead if you want to give it back." },
      ],
    },
    {
      id: "whatsapp-reminders",
      title: "Turn WhatsApp reminders on or off",
      summary: "Pause or resume the WhatsApp messages customers get about their appointment.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Appointments and press Appointment settings.", go: APPOINTMENTS },
        {
          text: "Press the WhatsApp tab.",
          shot: {
            id: "appointments-whatsapp-reminders",
            path: "/settings/appointments",
            alt: "The WhatsApp tab of Appointment settings, with the WhatsApp notifications switch and the slot offer settings.",
            clicks: ["Appointment settings", "WhatsApp"],
            crop: "dialog",
            tolerate: NO_CALENDAR,
          },
        },
        { text: "Switch WhatsApp notifications off to pause every message, or on to send them again." },
        { text: "Slot lookahead (days) and Slots offered set how far ahead and how many times are offered when a customer reschedules on WhatsApp." },
        { text: "Press Save." },
      ],
    },
  ],
  goodToKnow: [
    "This page has no button to book or move an appointment. Customers book on the website, and the booking then shows here from Google Calendar.",
    "Every location shares one set of hours. The location only sets the address of the booking.",
    "All hours are in Singapore time (SGT).",
    "Location switches apply at once. Everything else in Appointment settings is saved with Save.",
    "The re-adjustment fee is set in Costings, under Service fees. A fee that was not paid online is collected at the visit on a Staff order.",
    "Turning WhatsApp notifications off does not change bookings, calendar events or email invites.",
  ],
  related: ["partners", "costings-services", "orders", "results"],
  keywords: ["booking", "calendar", "schedule", "opening hours", "availability", "block time", "re-adjustment", "WhatsApp"],
};
