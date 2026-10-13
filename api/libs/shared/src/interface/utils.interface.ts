export interface ErrorResponse {
  success: boolean;
  message: string;
  error: {
    code: string;
    details?: any;
    validationErrors?: ValidationError[];
  };
  statusCode: number;
  timestamp: string;
  path: string;
}

export interface ValidationError {
  field: string;
  message: string;
}

export interface HttpExceptionResponse{
  message:string | string[];
  error?:string;
  statusCode?:number; 

}
export interface stackFrame{
  function:string;
  file:string;
  line:number;
  column?:number;
  
}
export interface SuccessResponse<T>{
  success:boolean;
  message:string;
  data:T;
  timestamp:string;
  path:string;
}

export interface APIResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  error?: Error;
  statusCode: number;
  path?: string;
  timestamp: string;
}