export interface FileStructure {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  url?: string;
  public_id?: string;
  width: number;
  height: number;
  fornmat: string;
  buffer: Buffer;
}

export interface PosterFilter {
  isAvailable?: boolean;
  category?: string;
  tags?: string | string[];
  title?: string;
  search?: string;
  dimensions?: string;
  material?: string;
  minPrice?: number;
  maxPrice?: number;
  minStock?: number;
  maxStock?: number;
  sortBy?: 'price' | 'stock' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
}

export interface FilterResponse {
  categories: string[];
  materials: string[];
  dimensions: string[];
}

export interface PosterImage {
  url: string;
  public_id: string;
  originalFilename?: string;
  format?: string;
  width?: number;
  height?: number;
}
 