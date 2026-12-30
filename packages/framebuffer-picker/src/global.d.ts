declare module "*.shader" {
  const value: string;
  export default value;
}

declare module "*.shaderc" {
  const value: Parameters<typeof import("@galacean/engine").Shader._createFromPrecompiled>[0];
  export default value;
}
