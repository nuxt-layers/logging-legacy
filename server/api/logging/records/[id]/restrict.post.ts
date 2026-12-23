import { defineEventHandler } from 'h3'
import { loggingHttp } from '../../../../utils/logging-http'
export default defineEventHandler(event=>loggingHttp(event,'restrict'))
