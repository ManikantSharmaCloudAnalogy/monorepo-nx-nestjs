"use client";
//test line added 
import Link from "next/link";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Landmark,
  MapPin,
  Minus,
  Pencil,
  PackageCheck,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Trash2,
  UserRound,
  WalletCards,
} from "lucide-react";
import { Dialog } from "@base-ui/react/dialog";
import { toast } from "sonner";
import { useCart } from "@/features/cart/use-cart";
import {
  getEmptyDeliveryPincode,
  getEstimatedDeliveryWindow,
  isValidIndianPincode,
  readSavedDeliveryPincode,
  subscribeToSavedDeliveryPincode,
} from "@/lib/delivery-estimate";
import {
  useAddSavedDeliveryAddressMutation,
  useGetSavedDeliveryAddressesQuery,
  useRemoveSavedDeliveryAddressMutation,
  useSetDefaultDeliveryAddressMutation,
  useUpdateSavedDeliveryAddressMutation,
  type SavedDeliveryAddress,
  type SaveDeliveryAddressInput,
} from "@/store/api/address.api";
import { useGetCurrentUserQuery } from "@/store/api/auth.api";
import {
  useCreateOrderMutation,
  useGetAvailableCouponsQuery,
  useGetShippingQuoteQuery,
  useInitiatePaymentMutation,
  useVerifyPaymentMutation,
  type OrderItem,
  type AvailableCoupon,
  type CouponQuote,
  type ShippingAddress,
  useValidateCouponMutation,
} from "@/store/api/order.api";

type PaymentMethod = "ONLINE" | "COD";

type CheckoutForm = {
  name: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  notes: string;
};

const emptyCheckoutForm: CheckoutForm = {
  name: "",
  email: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
  notes: "",
};

const subscribeToMount = () => () => undefined;
const getClientMountSnapshot = () => true;
const getServerMountSnapshot = () => false;

type RazorpayResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  handler: (response: RazorpayResponse) => void | Promise<void>;
  modal: { ondismiss: () => void };
};

type RazorpayInstance = {
  open: () => void;
  on: (event: "payment.failed", handler: (response: { error?: { description?: string } }) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

const indianStates = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
  "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu and Kashmir", "Ladakh",
];

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

const loadRazorpay = () =>
  new Promise<boolean>((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

const normalizeIndianPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("91") ? `+${digits}` : `+91${digits}`;
};

const getApiErrorMessage = (
  error: unknown,
  fallback = "Order confirmation failed.",
) => {
  if (!error || typeof error !== "object" || !("data" in error)) return fallback;
  const data = error.data;
  if (!data || typeof data !== "object" || !("message" in data)) return fallback;
  const message = data.message;
  return Array.isArray(message)
    ? message.join(". ")
    : typeof message === "string"
      ? message
      : fallback;
};

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-[calc(100vh-4rem)] flex-1 bg-background px-4 py-8 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1500px] animate-pulse">
            <div className="h-8 w-40 rounded bg-muted" />
            <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_375px]">
              <div className="space-y-5"><div className="h-52 rounded-lg bg-muted" /><div className="h-72 rounded-lg bg-muted" /><div className="h-48 rounded-lg bg-muted" /></div>
              <div className="h-[520px] rounded-lg bg-muted" />
            </div>
          </div>
        </main>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}

function CheckoutContent() {
  const {
    items,
    subtotal,
    incrementQuantity,
    decrementQuantity,
    removeFromCart,
    clearCart,
    validateCartAvailability,
  } = useCart();
  const { data: user, isLoading: checkingUser } = useGetCurrentUserQuery();
  const {
    data: savedAddressBook,
    isFetching: loadingSavedAddresses,
    isError: savedAddressesLoadError,
    refetch: refetchSavedAddresses,
  } = useGetSavedDeliveryAddressesQuery(user?.id ?? "", { skip: !user });
  const [addSavedAddress, { isLoading: addingSavedAddress }] =
    useAddSavedDeliveryAddressMutation();
  const [updateSavedAddress, { isLoading: updatingSavedAddress }] =
    useUpdateSavedDeliveryAddressMutation();
  const [setDefaultSavedAddress, { isLoading: settingDefaultSavedAddress }] =
    useSetDefaultDeliveryAddressMutation();
  const [removeSavedAddress, { isLoading: removingSavedAddress }] =
    useRemoveSavedDeliveryAddressMutation();
  const hasMounted = useSyncExternalStore(
    subscribeToMount,
    getClientMountSnapshot,
    getServerMountSnapshot,
  );
  const savedDeliveryPincode = useSyncExternalStore(
    subscribeToSavedDeliveryPincode,
    readSavedDeliveryPincode,
    getEmptyDeliveryPincode,
  );
  const [createOrder, { isLoading: creatingOrder }] = useCreateOrderMutation();
  const [initiatePayment, { isLoading: startingPayment }] = useInitiatePaymentMutation();
  const [verifyPayment, { isLoading: verifyingPayment }] = useVerifyPaymentMutation();
  const [validateCoupon, { isLoading: validatingCoupon }] = useValidateCouponMutation();
  const [method, setMethod] = useState<PaymentMethod>("ONLINE");
  const [storedForm, setForm] = useState<CheckoutForm>(emptyCheckoutForm);
  const [completedOrderId, setCompletedOrderId] = useState("");
  const [completedPaymentMethod, setCompletedPaymentMethod] = useState<PaymentMethod>("ONLINE");
  const [checkingAvailability, setCheckingAvailability] = useState(true);
  const [needsPriceReview, setNeedsPriceReview] = useState(false);
  const [selectedSavedAddressId, setSelectedSavedAddressId] = useState("");
  const [hasEditedPostalCode, setHasEditedPostalCode] = useState(false);
  const [isEditingSavedAddress, setIsEditingSavedAddress] = useState(false);
  const [addressLabel, setAddressLabel] = useState("Home");
  const [makeAddressDefault, setMakeAddressDefault] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    quote: CouponQuote;
    subtotal: number;
    state: string;
  } | null>(null);
  const itemsRef = useRef(items);
  const isNewCartAfterCompletion = Boolean(completedOrderId && items.length > 0);
  const currentForm = isNewCartAfterCompletion ? emptyCheckoutForm : storedForm;
  const form = {
    ...currentForm,
    postalCode:
      !completedOrderId && !hasEditedPostalCode
        ? currentForm.postalCode || savedDeliveryPincode
        : currentForm.postalCode,
  };
  const cartSignature = items
    .map((item) => `${item.posterId ?? item.id}:${item.quantity}`)
    .join("|");
  const hasUnavailableItems = items.some((item) => Boolean(item.availabilityIssue));
  const {
    data: priceBreakdown,
    error: quoteError,
    isFetching: loadingQuote,
  } = useGetShippingQuoteQuery({ subtotal, state: form.state }, { skip: !user });
  const {
    currentData: availableCoupons,
    isFetching: loadingAvailableCoupons,
    isError: availableCouponsError,
    refetch: refetchAvailableCoupons,
  } = useGetAvailableCouponsQuery(
    { subtotal },
    {
      skip: !user || subtotal <= 0,
      pollingInterval: 30_000,
      refetchOnFocus: true,
    },
  );

  const matchingAvailableCoupon = availableCoupons?.find(
    (coupon) => coupon.couponId === appliedCoupon?.quote.couponId,
  );
  const couponNeedsRefresh = Boolean(
    appliedCoupon &&
      (appliedCoupon.subtotal !== subtotal ||
        appliedCoupon.state !== form.state ||
        (availableCoupons &&
          (!matchingAvailableCoupon ||
            matchingAvailableCoupon.couponCode !== appliedCoupon.quote.couponCode ||
            matchingAvailableCoupon.discountAmount !==
              appliedCoupon.quote.discountAmount))),
  );
  const couponQuote =
    appliedCoupon?.subtotal === subtotal && appliedCoupon.state === form.state
      ? appliedCoupon.quote
      : null;
  const finalPriceBreakdown = couponQuote ?? priceBreakdown;
  const shippingCost = finalPriceBreakdown?.shippingCost ?? 0;
  const taxAmount = finalPriceBreakdown?.taxAmount ?? 0;
  const total = finalPriceBreakdown?.totalPrice ?? subtotal;
  const isSubmitting =
    startingPayment ||
    verifyingPayment ||
    creatingOrder ||
    validatingCoupon ||
    couponNeedsRefresh;
  const panelClass = "overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm";
  const fieldClass = "mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring";
  const isAddressMutationRunning =
    addingSavedAddress ||
    updatingSavedAddress ||
    settingDefaultSavedAddress ||
    removingSavedAddress;
  const savedAddresses = savedAddressBook?.addresses ?? [];
  const orderedSavedAddresses = [...savedAddresses].sort(
    (first, second) => Number(second.isDefault) - Number(first.isDefault),
  );
  const selectedSavedAddress = savedAddresses.find(
    (address) => address.id === selectedSavedAddressId,
  );

  const applySavedAddress = useCallback(
    (address: SavedDeliveryAddress) => {
      setHasEditedPostalCode(true);
      setSelectedSavedAddressId(address.id);
      setIsEditingSavedAddress(false);
      setAddressLabel(address.label);
      setMakeAddressDefault(address.isDefault);
      setForm((current) => ({
        ...(isNewCartAfterCompletion ? emptyCheckoutForm : current),
        name: address.recipientName,
        phone: address.phone,
        addressLine1: address.addressLine1,
        addressLine2: address.addressLine2 ?? "",
        city: address.city,
        state: address.state,
        postalCode: address.postalCode,
      }));
      if (isNewCartAfterCompletion) setCompletedOrderId("");
    },
    [isNewCartAfterCompletion],
  );

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    if (!hasMounted || !cartSignature) return;

    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      setCheckingAvailability(true);
      const result = await validateCartAvailability(itemsRef.current);
      if (!active) return;
      if (result.priceChanged) setNeedsPriceReview(true);
      setCheckingAvailability(false);
    });

    return () => {
      active = false;
    };
  }, [cartSignature, hasMounted, validateCartAvailability]);

  const updateForm = <K extends keyof CheckoutForm>(key: K, value: CheckoutForm[K]) => {
    if (key === "postalCode") setHasEditedPostalCode(true);
    setForm((current) => ({
      ...(isNewCartAfterCompletion ? emptyCheckoutForm : current),
      [key]: value,
    }));
    if (isNewCartAfterCompletion) setCompletedOrderId("");
  };

  const getCustomer = () => ({
    name: form.name.trim() || user?.name || "",
    email: form.email.trim() || user?.email || "",
    phone: normalizeIndianPhone(form.phone),
  });

  const getItems = (): OrderItem[] => items.map((item) => ({
    posterId: item.posterId ?? item.id,
    quantity: item.quantity,
    price: item.price,
  }));

  const getShippingAddress = (): ShippingAddress => ({
    addressLine1: form.addressLine1.trim(),
    addressLine2: form.addressLine2.trim() || undefined,
    city: form.city.trim(),
    state: form.state,
    postalCode: form.postalCode.trim(),
    country: "India",
  });

  const handleSavedAddressSelection = (addressId: string) => {
    if (!addressId) {
      setHasEditedPostalCode(true);
      setSelectedSavedAddressId("");
      setIsEditingSavedAddress(false);
      setAddressLabel("Home");
      setMakeAddressDefault(false);
      setForm((current) => ({
        ...(isNewCartAfterCompletion ? emptyCheckoutForm : current),
        name: "",
        phone: "",
        addressLine1: "",
        addressLine2: "",
        city: "",
        state: "",
        postalCode: "",
      }));
      if (isNewCartAfterCompletion) setCompletedOrderId("");
      return;
    }

    const address = savedAddresses.find((entry) => entry.id === addressId);
    if (address) {
      applySavedAddress(address);
      return;
    }

    setSelectedSavedAddressId("");
    setIsEditingSavedAddress(false);
    setAddressLabel("Home");
    setMakeAddressDefault(false);
    toast.error("That saved address is no longer available. Enter it manually.");
  };

  const getAddressToSave = (): SaveDeliveryAddressInput | null => {
    if (!addressLabel.trim()) {
      toast.error("Enter a label for this saved address.");
      return null;
    }
    if (!getCustomer().name) {
      toast.error("Enter a recipient name before saving this address.");
      return null;
    }
    if (!/^\d{10}$/.test(form.phone)) {
      toast.error("Enter a valid 10-digit phone number before saving.");
      return null;
    }
    if (
      !form.addressLine1.trim() ||
      !form.city.trim() ||
      !form.state ||
      !isValidIndianPincode(form.postalCode.trim())
    ) {
      toast.error("Complete the address and enter a valid 6-digit Indian pincode starting with 1-9 before saving.");
      return null;
    }

    return {
      label: addressLabel.trim(),
      recipientName: getCustomer().name,
      phone: form.phone.trim(),
      ...getShippingAddress(),
      makeDefault: selectedSavedAddressId ? false : makeAddressDefault,
    };
  };

  const saveAddress = async () => {
    const address = getAddressToSave();
    if (!address) return;

    try {
      if (selectedSavedAddressId) {
        const result = await updateSavedAddress({
          addressId: selectedSavedAddressId,
          body: address,
        }).unwrap();
        setSelectedSavedAddressId(result.address.id);
        setIsEditingSavedAddress(false);
        setAddressLabel(result.address.label);
        setMakeAddressDefault(result.address.isDefault);
        toast.success("Saved address updated.");
      } else {
        const result = await addSavedAddress(address).unwrap();
        setSelectedSavedAddressId(result.address.id);
        setIsEditingSavedAddress(false);
        setAddressLabel(result.address.label);
        setMakeAddressDefault(result.address.isDefault);
        toast.success("Delivery address saved.");
      }
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Could not save this address."));
    }
  };

  const setAddressAsDefault = async () => {
    if (!selectedSavedAddress) return;

    try {
      await setDefaultSavedAddress(selectedSavedAddress.id).unwrap();
      setMakeAddressDefault(true);
      toast.success("Default delivery address updated.");
    } catch (error) {
      toast.error(
        getApiErrorMessage(error, "Could not update the default address."),
      );
    }
  };

  const deleteSavedAddress = async () => {
    if (!selectedSavedAddress) return;
    if (!window.confirm("Remove this saved delivery address?")) return;

    try {
      await removeSavedAddress(selectedSavedAddress.id).unwrap();
      setSelectedSavedAddressId("");
      setIsEditingSavedAddress(false);
      setMakeAddressDefault(false);
      toast.success("Saved address removed.");
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Could not remove this address."));
    }
  };

  const finishOrder = (orderId: string, paymentMethod: PaymentMethod) => {
    clearCart();
    setCouponCode("");
    setAppliedCoupon(null);
    setForm(emptyCheckoutForm);
    setSelectedSavedAddressId("");
    setIsEditingSavedAddress(false);
    setAddressLabel("Home");
    setMakeAddressDefault(false);
    setCompletedPaymentMethod(paymentMethod);
    setMethod("ONLINE");
    setCompletedOrderId(orderId || "confirmed");
    toast.success("Your order has been placed.");
  };

  const validateForm = () => {
    if (items.length === 0) {
      toast.error("Your cart is empty.");
      return false;
    }
    if (!getCustomer().name || !getCustomer().email || !form.phone.trim()) {
      toast.error("Enter your name, email, and phone number.");
      return false;
    }
    if (!/^\d{10}$/.test(form.phone)) {
      toast.error("Enter a valid 10-digit phone number.");
      return false;
    }
    if (!form.addressLine1.trim() || !form.city.trim() || !form.state || !isValidIndianPincode(form.postalCode.trim())) {
      toast.error("Complete your shipping address and enter a valid 6-digit Indian pincode starting with 1-9.");
      return false;
    }
    if (!priceBreakdown || quoteError) {
      toast.error("Shipping charges could not be confirmed. Please try again.");
      return false;
    }
    if (items.some((item) => !item.posterId && !item.id)) {
      toast.error("A cart item is missing its poster ID. Remove it and add it again.");
      return false;
    }
    return true;
  };

  const applyCoupon = async (couponCodeToApply = couponCode) => {
    const code = couponCodeToApply.trim();
    if (!code) {
      toast.error("Enter a coupon code.");
      return;
    }
    setCouponCode(code);
    setAppliedCoupon(null);
    try {
      const quote = await validateCoupon({
        code,
        subtotal,
        state: form.state,
      }).unwrap();
      setCouponCode(quote.couponCode);
      setAppliedCoupon({ quote, subtotal, state: form.state });
      toast.success(`${quote.couponCode} applied successfully.`);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "This coupon could not be applied."));
    }
  };

  useEffect(() => {
    if (!appliedCoupon || !couponNeedsRefresh) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const refreshedCoupon = await validateCoupon({
            code:
              matchingAvailableCoupon?.couponCode ??
              appliedCoupon.quote.couponCode,
            subtotal,
            state: form.state,
          }).unwrap();
          if (cancelled) return;

          const priceChanged =
            refreshedCoupon.couponId !== appliedCoupon.quote.couponId ||
            refreshedCoupon.couponCode !== appliedCoupon.quote.couponCode ||
            refreshedCoupon.discountAmount !==
              appliedCoupon.quote.discountAmount ||
            refreshedCoupon.shippingCost !== appliedCoupon.quote.shippingCost ||
            refreshedCoupon.taxAmount !== appliedCoupon.quote.taxAmount ||
            refreshedCoupon.totalPrice !== appliedCoupon.quote.totalPrice ||
            refreshedCoupon.amountUntilFreeShipping !==
              appliedCoupon.quote.amountUntilFreeShipping ||
            refreshedCoupon.remoteAreaSurcharge !==
              appliedCoupon.quote.remoteAreaSurcharge;

          setCouponCode(refreshedCoupon.couponCode);
          setAppliedCoupon({
            quote: refreshedCoupon,
            subtotal,
            state: form.state,
          });
          if (priceChanged) {
            toast.info(
              `Coupon refreshed. You now save ${formatPrice(refreshedCoupon.discountAmount)}.`,
            );
          }
        } catch (error) {
          if (cancelled) return;
          setCouponCode("");
          setAppliedCoupon(null);
          void refetchAvailableCoupons();
          toast.error(
            `${getApiErrorMessage(error, "This coupon could not be refreshed.")} The coupon was removed from your order.`,
          );
        }
      })();
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    appliedCoupon,
    couponNeedsRefresh,
    form.state,
    matchingAvailableCoupon,
    refetchAvailableCoupons,
    subtotal,
    validateCoupon,
  ]);

  const renderAvailableCoupon = (coupon: AvailableCoupon) => (
    <li key={coupon.couponId} className="flex items-center justify-between gap-3 rounded-md bg-muted/50 px-2.5 py-2 text-xs">
      <span className="min-w-0">
        <span className="font-semibold">{coupon.couponCode}</span>
        <span className="ml-1.5 text-muted-foreground">
          {coupon.discountType === "PERCENTAGE"
            ? `${coupon.discountValue}% off`
            : `${formatPrice(coupon.discountValue)} off`}
          {" · Save "}{formatPrice(coupon.discountAmount)}
        </span>
      </span>
      <button
        type="button"
        onClick={() => void applyCoupon(coupon.couponCode)}
        disabled={validatingCoupon || isSubmitting}
        aria-label={`Apply coupon ${coupon.couponCode}`}
        className="shrink-0 font-semibold text-primary underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Apply
      </button>
    </li>
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validateForm()) return;

    setCheckingAvailability(true);
    const availability = await validateCartAvailability(items);
    setCheckingAvailability(false);
    if (!availability.valid) {
      toast.error(
        availability.couldNotVerify
          ? "We couldn't verify every poster's availability. Please check again before ordering."
          : "Remove the unavailable poster or adjust its quantity before continuing.",
      );
      return;
    }
    if (availability.priceChanged || needsPriceReview) {
      setNeedsPriceReview(false);
      toast.error("Cart prices were updated. Review the new total, then continue.");
      return;
    }

    const customer = getCustomer();
    const orderItems = getItems();
    const shippingAddress = getShippingAddress();
    const appliedCouponCode = couponQuote?.couponCode;

    if (method === "COD") {
      try {
        const order = await createOrder({
          customer,
          items: orderItems,
          shippingAddress,
          paymentDetails: { method: "COD", amount: total, currency: "INR" },
          shippingCost,
          taxAmount,
          totalPrice: total,
          couponCode: appliedCouponCode,
          notes: form.notes.trim() || undefined,
        }).unwrap();
        finishOrder(order._id ?? order.id ?? "", method);
      } catch (error) {
        toast.error(getApiErrorMessage(error));
      }
      return;
    }

    const razorpayReady = await loadRazorpay();
    if (!razorpayReady || !window.Razorpay) {
      toast.error("Razorpay could not be loaded. Check your connection and try again.");
      return;
    }

    try {
      const paymentOrder = await initiatePayment({
        items: orderItems,
        totalPrice: total,
        shippingAddress,
        customer,
        couponCode: appliedCouponCode,
        notes: form.notes.trim() || undefined,
      }).unwrap();
      const razorpay = new window.Razorpay({
        key: paymentOrder.keyId,
        amount: paymentOrder.amount,
        currency: paymentOrder.currency,
        name: "Poster Parlour",
        description: `${items.length} poster${items.length === 1 ? "" : "s"} order`,
        order_id: paymentOrder.orderId,
        prefill: { ...customer, contact: customer.phone },
        theme: { color: "#17251b" },
        handler: async (response) => {
          try {
            const order = await verifyPayment({
              ...response,
              customer,
              items: orderItems,
              shippingAddress,
              totalPrice: total,
              shippingCost,
              taxAmount,
              couponCode: appliedCouponCode,
              notes: form.notes.trim() || undefined,
            }).unwrap();
            finishOrder(order._id ?? order.id ?? "", method);
          } catch (error) {
            toast.error(
              `Payment was received, but order confirmation failed: ${getApiErrorMessage(error)} Payment reference: ${response.razorpay_payment_id}. Please check your orders or contact support before paying again.`,
              { duration: 10000 },
            );
          }
        },
        modal: { ondismiss: () => undefined },
      });
      razorpay.on("payment.failed", ({ error }) => {
        toast.error(error?.description ?? "Payment failed. Please try again.");
      });
      razorpay.open();
    } catch {
      toast.error("Payment could not be started. Please try again.");
    }
  };

  const recheckAvailability = async () => {
    setCheckingAvailability(true);
    const result = await validateCartAvailability(itemsRef.current);
    if (result.priceChanged) setNeedsPriceReview(true);
    setCheckingAvailability(false);
    if (result.valid) {
      toast.success("Poster availability is up to date.");
    } else {
      toast.error(
        result.couldNotVerify
          ? "We couldn't verify every poster's availability. Please try again."
          : "Some posters are unavailable or have limited stock.",
      );
    }
  };

  if (!hasMounted || checkingUser) {
    return <main className="flex min-h-[calc(100vh-4rem)] flex-1 items-center justify-center bg-background text-muted-foreground">Loading checkout…</main>;
  }

  if (!user) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col items-center justify-center bg-background px-5 text-center text-foreground">
        <h1 className="text-2xl font-semibold">Sign in to checkout</h1>
        <p className="mt-2 text-sm text-muted-foreground">Your account is needed to place and track an order.</p>
        <Link href="/login?redirect=/checkout" className="mt-5 inline-flex min-h-11 items-center bg-primary px-5 text-sm font-semibold text-primary-foreground">Sign in</Link>
      </main>
    );
  }

  if (completedOrderId && items.length === 0) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 items-center justify-center bg-background px-5 py-10 text-foreground">
        <section className="w-full max-w-lg rounded-lg border border-border bg-card p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto size-12 text-emerald-600" />
          <h1 className="mt-4 text-2xl font-semibold">Order placed</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {completedPaymentMethod === "COD"
              ? "Your order has been placed. You can pay when it is delivered."
              : "Your Poster Parlour order is confirmed."}
          </p>
          {completedOrderId !== "confirmed" && <p className="mt-3 text-xs text-muted-foreground">Order ID: {completedOrderId}</p>}
          <Link href="/myorder" className="mt-6 inline-flex min-h-11 items-center justify-center bg-primary px-5 text-sm font-semibold text-primary-foreground">View my orders</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-4rem)] flex-1 bg-background text-foreground">
      <div className="mx-auto max-w-[1500px] px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
        <Link href="/posters" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="size-4" /> Back to posters
        </Link>
        <div className="mt-5">
          <h1 className="text-3xl font-semibold">Checkout</h1>
          <p className="mt-1 text-sm text-muted-foreground sm:text-base">Complete your order and we&apos;ll ship your posters right away.</p>
        </div>

        <section className="mt-7 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600"><UserRound className="size-5" /></span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600"><ShieldCheck className="size-4" /> Verified</span>
        </section>

        <form onSubmit={handleSubmit} className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_375px] xl:gap-8">
          <div className="space-y-5">
            <section className={panelClass}>
              <div className="border-b border-border px-5 py-4 sm:px-6">
                <h2 className="flex items-center gap-2 text-base font-semibold"><UserRound className="size-4" /> Customer Information</h2>
                <p className="mt-1 text-sm text-muted-foreground">Provide your contact details for order updates.</p>
              </div>
              <div className="grid gap-4 p-5 sm:grid-cols-2 sm:px-6 sm:py-5">
                <label className="text-sm font-medium sm:col-span-2">Full Name *
                  <input required autoComplete="name" value={form.name || user.name} onChange={(event) => updateForm("name", event.target.value)} className={fieldClass} />
                </label>
                <label className="text-sm font-medium">Email
                  <input required type="email" autoComplete="email" value={form.email || user.email} onChange={(event) => updateForm("email", event.target.value)} className={fieldClass} />
                </label>
                <label className="text-sm font-medium">Phone Number *
                  <input required type="tel" autoComplete="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} placeholder="9876543210" value={form.phone} onChange={(event) => updateForm("phone", event.target.value.replace(/\D/g, "").slice(0, 10))} className={fieldClass} />
                </label>
              </div>
            </section>

            <section className={panelClass}>
              <div className="border-b border-border px-5 py-4 sm:px-6">
                <h2 className="flex items-center gap-2 text-base font-semibold"><MapPin className="size-4" /> Shipping Address</h2>
                <p className="mt-1 text-sm text-muted-foreground">Where should we deliver your posters?</p>
              </div>
              <div className="space-y-4 border-b border-border p-5 sm:px-6 sm:py-5">
                <label className="block text-sm font-medium">
                  Saved delivery address
                  <select
                    value={selectedSavedAddress?.id ?? ""}
                    onChange={(event) =>
                      handleSavedAddressSelection(event.target.value)
                    }
                    disabled={isAddressMutationRunning}
                    className={fieldClass}
                    aria-label="Saved delivery address"
                  >
                    <option value="">Add address</option>
                    {orderedSavedAddresses.map((address) => (
                      <option key={address.id} value={address.id}>
                       {address.label} - {address.addressLine1}, {address.city}
                        {address.isDefault ? " (Default)" : ""}
                      </option>
                    ))}
                  </select>
                </label>

                {loadingSavedAddresses && (
                  <p className="text-sm text-muted-foreground">
                    Loading saved addresses…
                  </p>
                )}

                {savedAddressesLoadError && (
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                    <p className="text-muted-foreground">
                      Saved addresses could not be loaded. You can still enter
                      an address manually.
                    </p>
                    <button
                      type="button"
                      onClick={() => void refetchSavedAddresses()}
                      className="font-medium text-foreground underline underline-offset-4"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {selectedSavedAddress && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/50 p-3">
                    <p className="text-sm text-muted-foreground">
                      {selectedSavedAddress.isDefault
                        ? "This is your default address."
                        : "This address is saved to your account."}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {!selectedSavedAddress.isDefault && (
                        <button
                          type="button"
                          onClick={setAddressAsDefault}
                          disabled={isAddressMutationRunning}
                          className="min-h-9 rounded-md border border-border px-3 text-sm font-medium hover:bg-background disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Make default
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsEditingSavedAddress(true)}
                        disabled={isAddressMutationRunning}
                        aria-label={`Edit saved address ${selectedSavedAddress.label}`}
                        title="Edit saved address"
                        className="inline-flex size-9 items-center justify-center rounded-md border border-border hover:bg-background disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={deleteSavedAddress}
                        disabled={isAddressMutationRunning}
                        aria-label={`Remove saved address ${selectedSavedAddress.label}`}
                        title="Remove saved address"
                        className="inline-flex size-9 items-center justify-center rounded-md border border-border text-destructive hover:bg-background disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
                  {(!selectedSavedAddressId || isEditingSavedAddress) && (
                    <label className="text-sm font-medium">
                      {selectedSavedAddressId
                        ? "Saved address label"
                        : "Save this address as"}
                      <input
                        value={addressLabel}
                        onChange={(event) => setAddressLabel(event.target.value)}
                        disabled={isAddressMutationRunning}
                        maxLength={40}
                        placeholder="Home"
                        className={fieldClass}
                        aria-label="Saved address label"
                      />
                    </label>
                  )}
                  {!selectedSavedAddressId && (
                    <label className="flex min-h-10 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={makeAddressDefault}
                        onChange={(event) =>
                          setMakeAddressDefault(event.target.checked)
                        }
                        disabled={isAddressMutationRunning}
                        className="size-4 accent-foreground"
                      />
                      Make this my default address
                    </label>
                  )}
                  {!selectedSavedAddressId ? (
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={saveAddress}
                        disabled={
                          isAddressMutationRunning ||
                          savedAddresses.length >= 10
                        }
                        className="min-h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isAddressMutationRunning ? "Saving…" : "Save address"}
                      </button>
                      {!selectedSavedAddress &&
                        savedAddresses.length >= 10 && (
                          <p className="mt-2 text-sm text-muted-foreground">
                            You have reached the limit of 10 saved addresses.
                          </p>
                        )}
                    </div>
                  ) : isEditingSavedAddress ? (
                    <div className="flex flex-wrap gap-2 sm:col-span-2">
                      <button
                        type="button"
                        onClick={saveAddress}
                        disabled={isAddressMutationRunning}
                        className="min-h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isAddressMutationRunning
                          ? "Saving…"
                          : "Save changes to address"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedSavedAddress) {
                            applySavedAddress(selectedSavedAddress);
                          }
                        }}
                        disabled={isAddressMutationRunning}
                        className="min-h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="grid gap-4 p-5 sm:grid-cols-2 sm:px-6 sm:py-5">
                <label className="text-sm font-medium sm:col-span-2">Address Line *
                  <input required autoComplete="address-line1" value={form.addressLine1} onChange={(event) => updateForm("addressLine1", event.target.value)} placeholder="123 Main Street, Apartment 4B" className={fieldClass} />
                </label>
                <label className="text-sm font-medium sm:col-span-2">Landmark / Apt (optional)
                  <input autoComplete="address-line2" value={form.addressLine2} onChange={(event) => updateForm("addressLine2", event.target.value)} className={fieldClass} />
                </label>
                <label className="text-sm font-medium">City *
                  <input required autoComplete="address-level2" value={form.city} onChange={(event) => updateForm("city", event.target.value)} className={fieldClass} />
                </label>
                <label className="text-sm font-medium">Pincode *
                  <input required autoComplete="postal-code" inputMode="numeric" pattern="[1-9][0-9]{5}" title="Enter a 6-digit Indian pincode starting with 1–9." maxLength={6} value={form.postalCode} onChange={(event) => updateForm("postalCode", event.target.value)} placeholder="400001" className={fieldClass} />
                  {isValidIndianPincode(form.postalCode) && (
                    <span className="mt-1.5 block text-xs font-normal text-muted-foreground">
                      Approximate delivery: {getEstimatedDeliveryWindow()} (weekends excluded; public holidays may affect timing).
                    </span>
                  )}
                </label>
                <label className="text-sm font-medium sm:col-span-2">State *
                  <select required autoComplete="address-level1" value={form.state} onChange={(event) => updateForm("state", event.target.value)} className={fieldClass}>
                    <option value="">Select your state</option>
                    {indianStates.map((state) => <option key={state} value={state}>{state}</option>)}
                  </select>
                </label>
              </div>
            </section>

            <section className={panelClass}>
              <div className="border-b border-border px-5 py-4 sm:px-6">
                <h2 className="flex items-center gap-2 text-base font-semibold"><WalletCards className="size-4" /> Payment Method</h2>
                <p className="mt-1 text-sm text-muted-foreground">Choose how you&apos;d like to pay for your order.</p>
              </div>
              <fieldset className="grid gap-3 p-5 sm:grid-cols-2 sm:px-6 sm:py-5">
                <legend className="sr-only">Payment method</legend>
                <label className={`relative flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border p-4 text-center transition-colors ${method === "ONLINE" ? "border-foreground ring-1 ring-foreground" : "border-border hover:bg-muted/50"}`}>
                  <input className="sr-only" type="radio" name="paymentMethod" value="ONLINE" checked={method === "ONLINE"} onChange={() => setMethod("ONLINE")} />
                  {method === "ONLINE" && <CheckCircle2 className="absolute right-3 top-3 size-4" />}
                  <CreditCard className="mb-2 size-6" />
                  <span className="text-sm font-semibold">Pay Online</span>
                  <span className="mt-1 text-xs text-muted-foreground">Card, UPI, Net Banking</span>
                </label>
                <label className={`relative flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border p-4 text-center transition-colors ${method === "COD" ? "border-foreground ring-1 ring-foreground" : "border-border hover:bg-muted/50"}`}>
                  <input className="sr-only" type="radio" name="paymentMethod" value="COD" checked={method === "COD"} onChange={() => setMethod("COD")} />
                  {method === "COD" && <CheckCircle2 className="absolute right-3 top-3 size-4" />}
                  <Landmark className="mb-2 size-6" />
                  <span className="text-sm font-semibold">Cash on Delivery</span>
                  <span className="mt-1 text-xs text-muted-foreground">Pay when you receive</span>
                </label>
              </fieldset>
            </section>

            <section className={panelClass}>
              <div className="border-b border-border px-5 py-4 sm:px-6">
                <h2 className="text-base font-semibold">Additional Notes</h2>
                <p className="mt-1 text-sm text-muted-foreground">Any special instructions for your order? (Optional)</p>
              </div>
              <div className="p-5 sm:px-6 sm:py-5">
                <textarea rows={3} value={form.notes} onChange={(event) => updateForm("notes", event.target.value)} placeholder="E.g., Please leave at the door, call before delivery..." className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
              </div>
            </section>
          </div>

          <aside className={`${panelClass} lg:sticky lg:top-24`}>
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold"><ShoppingCart className="size-4" /> Order Summary</h2>
                <p className="mt-1 text-sm text-muted-foreground">Review your items before completing your order.</p>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">{items.reduce((sum, item) => sum + item.quantity, 0)} items</span>
            </div>

            {items.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <PackageCheck className="mx-auto size-8 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium">Your cart is empty</p>
                <Link href="/posters" className="mt-4 inline-flex text-sm font-semibold underline underline-offset-4">Browse posters</Link>
              </div>
            ) : (
              <>
                <div className="max-h-[420px] space-y-3 overflow-y-auto p-4 sm:p-5">
                  {items.map((item) => (
                    <article key={item.id} className="flex gap-3 rounded-md bg-muted/40 p-3">
                      <div className="size-[72px] shrink-0 overflow-hidden rounded-md border border-border bg-background">
                        {item.imageUrl ? (
                          // Poster images are hosted remotely by the inventory API.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.imageUrl} alt={item.title} className="size-full object-contain" />
                        ) : <PackageCheck className="m-5 size-6 text-muted-foreground" />}
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <h3 className="truncate text-sm font-semibold" title={item.title}>{item.title}</h3>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{[item.dimensions, item.material].filter(Boolean).join(" · ") || "Poster"}</p>
                        {item.availabilityIssue && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{item.availabilityIssue}</p>}
                        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => decrementQuantity(item.id)} disabled={item.quantity <= 1} aria-label={`Decrease ${item.title} quantity`} className="inline-flex size-7 items-center justify-center rounded-md border border-border disabled:opacity-40"><Minus className="size-3.5" /></button>
                            <span className="min-w-6 text-center text-sm">{item.quantity}</span>
                            <button type="button" onClick={() => incrementQuantity(item.id)} disabled={item.quantity >= item.stock} aria-label={`Increase ${item.title} quantity`} className="inline-flex size-7 items-center justify-center rounded-md border border-border disabled:opacity-40"><Plus className="size-3.5" /></button>
                          </div>
                          <span className="text-sm font-bold">{formatPrice(item.price * item.quantity)}</span>
                          <button type="button" onClick={() => removeFromCart(item.id)} aria-label={`Remove ${item.title}`} className="inline-flex size-7 items-center justify-center text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                <div className="border-t border-border px-5 py-4">
                  {checkingAvailability && <p role="status" className="mb-3 text-sm text-muted-foreground">Checking poster availability…</p>}
                  {!checkingAvailability && hasUnavailableItems && (
                    <div role="alert" className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                      Remove unavailable posters or update quantities before placing your order.
                      <button type="button" onClick={recheckAvailability} className="ml-2 font-semibold underline underline-offset-2">
                        Check again
                      </button>
                    </div>
                  )}
                  {needsPriceReview && <p role="status" className="mb-3 text-sm text-amber-700 dark:text-amber-400">One or more prices changed. Review the updated total before continuing.</p>}
                  <div className={`mb-4 flex items-center gap-2 rounded-md px-3 py-2.5 text-xs font-medium ${finalPriceBreakdown?.amountUntilFreeShipping === 0 ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}>
                    <PackageCheck className="size-4 shrink-0" />
                    {loadingQuote ? "Checking shipping charges…" : quoteError ? "Shipping quote unavailable" : finalPriceBreakdown?.amountUntilFreeShipping === 0 ? finalPriceBreakdown.remoteAreaSurcharge > 0 ? `Free standard shipping · ${formatPrice(finalPriceBreakdown.remoteAreaSurcharge)} remote-area surcharge` : "You qualify for free shipping!" : `Add ${formatPrice(finalPriceBreakdown?.amountUntilFreeShipping ?? 0)} for free standard shipping`}
                  </div>
                  {quoteError && <p role="alert" className="mb-3 text-xs text-destructive">Shipping fees could not be loaded. Refresh or try again before paying.</p>}
                  <section aria-label="Coupon code" className="mb-5 rounded-md border border-border p-3">
                    <label htmlFor="checkout-coupon" className="flex items-center gap-2 text-sm font-medium">
                      <Tag className="size-4" aria-hidden="true" />
                      Coupon code
                    </label>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Discount applies to items; tax and free-shipping eligibility are recalculated.
                    </p>
                    <div className="mt-2 flex gap-2">
                      <input
                        id="checkout-coupon"
                        type="text"
                        value={couponCode}
                        onChange={(event) => {
                          setCouponCode(event.target.value);
                          setAppliedCoupon(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void applyCoupon();
                          }
                        }}
                        maxLength={32}
                        autoComplete="off"
                        placeholder="Enter code"
                        className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <button
                        type="button"
                        onClick={() => void applyCoupon()}
                        disabled={validatingCoupon || isSubmitting || !couponCode.trim() || items.length === 0}
                        className="min-h-10 rounded-md border border-border px-4 text-sm font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {validatingCoupon ? "Checking…" : "Apply"}
                      </button>
                    </div>
                    {couponNeedsRefresh ? (
                      <p role="status" className="mt-2 text-xs text-muted-foreground">
                        Refreshing coupon for your updated order…
                      </p>
                    ) : couponQuote ? (
                      <div role="status" className="mt-2 flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                        <span>{couponQuote.couponCode} applied · you save {formatPrice(couponQuote.discountAmount)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setCouponCode("");
                            setAppliedCoupon(null);
                          }}
                          className="font-semibold underline underline-offset-2"
                        >
                          Remove
                        </button>
                      </div>
                    ) : appliedCoupon ? (
                      <p role="status" className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                        Your coupon needs to be refreshed for this order.
                      </p>
                    ) : null}
                    <div className="mt-3 border-t border-border pt-3">
                      <p className="text-xs font-semibold">Available for this order</p>
                      {loadingAvailableCoupons ? (
                        <p role="status" className="mt-2 text-xs text-muted-foreground">Checking available coupons…</p>
                      ) : availableCouponsError ? (
                        <p role="alert" className="mt-2 text-xs text-destructive">
                          Couldn’t load available coupons. You can still enter a code manually.{" "}
                          <button
                            type="button"
                            onClick={() => void refetchAvailableCoupons()}
                            className="font-semibold underline underline-offset-2"
                          >
                            Try again
                          </button>
                        </p>
                      ) : availableCoupons?.length ? (
                        <>
                          <ul className="mt-2 space-y-2">
                            {availableCoupons.slice(0, 2).map(renderAvailableCoupon)}
                          </ul>
                          {availableCoupons.length > 2 && (
                            <Dialog.Root>
                              <Dialog.Trigger
                                type="button"
                                className="mt-2 text-xs font-semibold text-primary underline underline-offset-2"
                              >
                                View {availableCoupons.length - 2} more coupon{availableCoupons.length - 2 === 1 ? "" : "s"}
                              </Dialog.Trigger>
                              <Dialog.Portal>
                                <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
                                <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-4 outline-none">
                                  <Dialog.Popup className="w-full max-w-md rounded-lg border border-border bg-card p-5 text-card-foreground shadow-xl">
                                    <div className="flex items-start justify-between gap-4">
                                      <div>
                                        <Dialog.Title className="text-base font-semibold">
                                          More available coupons
                                        </Dialog.Title>
                                        <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                                          These coupons are available for your current order.
                                        </Dialog.Description>
                                      </div>
                                      <Dialog.Close
                                        type="button"
                                        className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                                      >
                                        Close
                                      </Dialog.Close>
                                    </div>
                                    <ul className="mt-4 max-h-[60vh] space-y-2 overflow-y-auto">
                                      {availableCoupons.slice(2).map(renderAvailableCoupon)}
                                    </ul>
                                  </Dialog.Popup>
                                </Dialog.Viewport>
                              </Dialog.Portal>
                            </Dialog.Root>
                          )}
                        </>
                      ) : (
                        <p className="mt-2 text-xs text-muted-foreground">
                          No coupons are currently available for this order.
                        </p>
                      )}
                    </div>
                  </section>
                  <dl className="space-y-3 text-sm">
                    <div className="flex justify-between gap-3 text-muted-foreground"><dt>Subtotal</dt><dd className="text-foreground">{formatPrice(subtotal)}</dd></div>
                    {couponQuote && <div className="flex justify-between gap-3 text-emerald-700 dark:text-emerald-400"><dt>Coupon ({couponQuote.couponCode})</dt><dd>-{formatPrice(couponQuote.discountAmount)}</dd></div>}
                    <div className="flex justify-between gap-3 text-muted-foreground"><dt>Shipping</dt><dd className={shippingCost === 0 ? "text-emerald-600" : "text-foreground"}>{loadingQuote ? "…" : shippingCost === 0 ? "FREE" : formatPrice(shippingCost)}</dd></div>
                    <div className="flex justify-between gap-3 text-muted-foreground"><dt>GST (18%)</dt><dd className="text-foreground">{loadingQuote ? "…" : formatPrice(taxAmount)}</dd></div>
                  </dl>
                  <div className="mt-4 flex items-center justify-between border-t border-border pt-4 text-base font-bold"><span>Total</span><span>{loadingQuote ? "…" : formatPrice(total)}</span></div>
                  <button type="submit" disabled={isSubmitting || checkingAvailability || hasUnavailableItems || loadingQuote || Boolean(quoteError) || items.length === 0} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">
                    {isSubmitting || checkingAvailability ? "Checking availability…" : method === "ONLINE" ? <><CreditCard className="size-4" /> Pay securely · {formatPrice(total)}</> : <>Place COD order · {formatPrice(total)}</>}
                  </button>
                  <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground"><ShieldCheck className="size-3.5" /> Secure checkout with backend-verified totals</p>
                </div>
              </>
            )}
          </aside>
        </form>
      </div>
    </main>
  );
}