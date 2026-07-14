import type { Frequency } from "./types";

// Shopping aisles, in the order we shop them.
export const SHOPPING_CATEGORIES = [
  "Fruit & veg",
  "Meat",
  "Dairy",
  "Bakery",
  "Frozen",
  "Pantry",
  "Cleaning",
  "Toiletries",
  "Other",
] as const;

export type ShoppingCategory = (typeof SHOPPING_CATEGORIES)[number];

// A short, friendly set of job categories.
export const JOB_CATEGORIES = [
  "Kitchen",
  "Cleaning",
  "Laundry",
  "Pets",
  "Outdoors",
  "Rubbish",
  "Homework",
  "Other",
] as const;

export const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: "daily", label: "Every day" },
  { value: "weekdays", label: "Weekdays" },
  { value: "weekends", label: "Weekends" },
  { value: "custom", label: "Certain days" },
];

// 0 = Sunday, to match JavaScript's Date.getDay().
export const WEEKDAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_INITIAL = ["S", "M", "T", "W", "T", "F", "S"];
