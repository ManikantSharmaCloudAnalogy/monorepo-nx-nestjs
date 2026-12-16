export const DELIVERY_PINCODE_SESSION_KEY = "poster-parlor:delivery-pincode";
const DELIVERY_PINCODE_CHANGE_EVENT = "poster-parlor:delivery-pincode-change";

export const isValidIndianPincode = (pincode: string) => /^[1-9]\d{5}$/.test(pincode);

export const subscribeToSavedDeliveryPincode = (onChange: () => void) => {
  if (typeof window === "undefined") return () => undefined;

  window.addEventListener(DELIVERY_PINCODE_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(DELIVERY_PINCODE_CHANGE_EVENT, onChange);
};

export const getEmptyDeliveryPincode = () => "";

const addBusinessDays = (date: Date, days: number) => {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  let addedDays = 0;

  while (addedDays < days) {
    result.setDate(result.getDate() + 1);
    if (result.getDay() !== 0 && result.getDay() !== 6) addedDays += 1;
  }

  return result;
};

export const getEstimatedDeliveryWindow = (from = new Date()) => {
  const formatter = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const earliest = formatter.format(addBusinessDays(from, 4));
  const latest = formatter.format(addBusinessDays(from, 7));

  return `${earliest} – ${latest}`;
};

export const readSavedDeliveryPincode = () => {
  if (typeof window === "undefined") return "";

  try {
    const pincode =
      window.sessionStorage.getItem(DELIVERY_PINCODE_SESSION_KEY) ?? "";
    return isValidIndianPincode(pincode) ? pincode : "";
  } catch (error) {
    console.error("Could not read the delivery pincode from this session:", error);
    return "";
  }
};

export const saveDeliveryPincode = (pincode: string) => {
  if (!isValidIndianPincode(pincode)) {
    throw new Error("Cannot save an invalid Indian pincode.");
  }
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.setItem(DELIVERY_PINCODE_SESSION_KEY, pincode);
    window.dispatchEvent(new Event(DELIVERY_PINCODE_CHANGE_EVENT));
  } catch (error) {
    console.error("Could not save the delivery pincode for this session:", error);
  }
};
