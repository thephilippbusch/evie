# Adds to the images in compose.yaml, which bake reads too; blocks with the same
# name merge. Build an app's images with `docker buildx bake <app>`.
#
# - A group per app with more than one image, named after the app. An app with
#   one image is already a target of that name. CI passes the affected apps as
#   bake targets.
# - A target per image with its layer cache. CI sets CACHE, and CACHE_WRITE on
#   pushes to main; a local build has no cache.

# Registry prefix of the layer cache, such as ghcr.io/<owner>/evie.
variable "CACHE" {
  default = ""
}

# Whether to write the layer cache, not only read it.
variable "CACHE_WRITE" {
  default = false
}

function "cache_from" {
  params = [image]
  result = CACHE == "" ? [] : ["type=registry,ref=${lower(CACHE)}/${image}:buildcache"]
}

function "cache_to" {
  params = [image]
  result = CACHE != "" && CACHE_WRITE ? ["type=registry,ref=${lower(CACHE)}/${image}:buildcache,mode=max"] : []
}

group "backend" {
  targets = ["backend", "backend-migrate"]
}

target "backend" {
  cache-from = cache_from("backend")
  cache-to   = cache_to("backend")
}

target "backend-migrate" {
  cache-from = cache_from("backend-migrate")
  cache-to   = cache_to("backend-migrate")
}

group "frontend" {
  targets = ["frontend", "frontend-migrate"]
}

target "frontend" {
  cache-from = cache_from("frontend")
  cache-to   = cache_to("frontend")
}

target "frontend-migrate" {
  cache-from = cache_from("frontend-migrate")
  cache-to   = cache_to("frontend-migrate")
}
