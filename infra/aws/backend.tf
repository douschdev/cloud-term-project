terraform {
  # Bucket, key, and region configured dynamically via -backend-config flags
  backend "s3" {
    encrypt      = true
    use_lockfile = true
  }
}
