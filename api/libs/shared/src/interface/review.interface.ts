import type { PosterImage } from './inventory.interface';
export interface Review {
    id?:string;
    posterId?:string;
    userId?:string;
    rating:number;
    comment:string;
    images?: PosterImage[];
}