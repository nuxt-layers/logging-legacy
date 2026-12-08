<script setup lang="ts">
import { loggingRouteGuard } from '../../../utils/logging-route-guard'
definePageMeta({middleware:loggingRouteGuard})
</script>
<template><LoggingAdminPanel section="records" /></template>
