


export interface CartButtonProps {
  cartOpen: boolean;
  startCartOpen: (open: boolean) => void;
}
export interface CartState {
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  hasHydrated: boolean;
  revision: number;
  isDirty: boolean;
  ownerUserId: string | null;
  removedPosterIds: string[];
  clearServerCart: boolean;
}

export interface CartItemCardProps {
  item: CartItem;
  onIncrement: (id: string) => void;
  onDecrement: (id: string) => void;
  onRemove: (id: string) => void;
}
export interface CartItem {
  id: string;
  title: string;
  price: number;
  quantity: number;
  imageUrl?: string;
  stock: number;
  dimensions?: string;
  material?: string;
  posterId?: string;
  availabilityIssue?: string;
}
