from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("inventory", "0008_replenishmentpolicy_and_more")]

    operations = [
        migrations.AddField("stocktakesession", "submitted_at", models.DateTimeField(blank=True, null=True)),
        migrations.AddField("stocktakesession", "review_note", models.TextField(blank=True)),
        migrations.AddField("stocktakesession", "posting_reason", models.TextField(blank=True)),
        migrations.AddField("stocktakesession", "posted_coverage", models.JSONField(blank=True, null=True)),
    ]
