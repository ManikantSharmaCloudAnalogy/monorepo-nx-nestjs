import { configureStore } from "@reduxjs/toolkit";
import { setupListeners } from "@reduxjs/toolkit/query";

import authReducer from "./auth.slice";
import cartReducer from "./cart.slice";
import { authApi } from "../api/auth.api";
import { cartApi } from "../api/cart.api";
import "../api/address.api";
import { inventoryApi } from "../api/inventory.api";
import { orderApi } from "../api/order.api";
import { adminApi } from "../api/admin.api";
import { reviewApi } from "../api/review.api";
import { wishlistApi } from "../api/wishlist.api";
import { collectionApi } from "../api/collection.api";
import { posterQuestionApi } from "../api/poster-question.api";

export const store = configureStore({
  reducer: {
    auth: authReducer,
    cart: cartReducer,
    [authApi.reducerPath]: authApi.reducer,
    [cartApi.reducerPath]: cartApi.reducer,
    [inventoryApi.reducerPath]: inventoryApi.reducer,
    [orderApi.reducerPath]: orderApi.reducer,
    [adminApi.reducerPath]: adminApi.reducer,
    [reviewApi.reducerPath]: reviewApi.reducer,
    [wishlistApi.reducerPath]: wishlistApi.reducer,
    [collectionApi.reducerPath]: collectionApi.reducer,
    [posterQuestionApi.reducerPath]: posterQuestionApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }).concat(
      authApi.middleware,
      cartApi.middleware,
      inventoryApi.middleware,
      orderApi.middleware,
      adminApi.middleware,
      reviewApi.middleware,
      wishlistApi.middleware,
      collectionApi.middleware,
      posterQuestionApi.middleware,
    ),
});

setupListeners(store.dispatch);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export default store;
