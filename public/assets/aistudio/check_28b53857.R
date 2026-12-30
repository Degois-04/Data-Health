args <- commandArgs(trailingOnly = TRUE)
df <- read.csv(args[1], check.names = FALSE, fileEncoding = "UTF-8-BOM",
               na.strings = c("", "NA", "N/A", "null"))
num <- df[vapply(df, is.numeric, logical(1))]
totals <- as.list(colSums(num, na.rm = TRUE))
cat(jsonlite::toJSON(list(rows = nrow(df), totals = totals),
                     auto_unbox = TRUE, digits = NA))
